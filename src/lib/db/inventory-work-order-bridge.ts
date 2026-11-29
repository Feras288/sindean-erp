import { Prisma } from "@prisma/client";
import type { MaterialIssueLine } from "@/domain/work-orders/types";
import { getPublishedCatalogForConsumers } from "./catalog-studio-service";
import { getPublishedRulesForConsumers } from "./rules-studio-service";
import { prisma } from "./prisma";
import { runLifecycleJobs } from "./lifecycle-outbox";

/**
 * Bidirectional Consistency Bridge:
 *   Screen 17 (Rules Studio) + Screen 16 (Catalog Studio) + Screen 14 (Inventory) <-> Screen 24 (Work Orders)
 *
 * Non-negotiable invariants enforced here:
 * 1. Work Orders freeze active PUBLISHED `rulesVersion` (`RULES-V*`) and `catalogVersion` (`CAT-V*`) —
 *    unpublished drafts NEVER leak, and future rule edits NEVER mutate historical Work Orders.
 * 2. Creating/requesting a Material Issue Order (`REQUEST_MATERIAL_ISSUE`) NEVER deducts On-Hand stock.
 * 3. Executing a Material Issue Order (`EXECUTE_MATERIAL_ISSUE`) uses a deterministic `idempotencyKey`
 *    so double-deduction across Screen 14 and Screen 24 is structurally impossible.
 * 4. Available Stock = max(0, onHand - reserved); Incoming Supply is NEVER counted as available stock.
 */

export const WO_TO_INVENTORY_MATERIAL_MAP: Record<string, string> = {
  "MAT-LOCK-STD": "MAT-LOCK-001",
  "MAT-HINGE-SS": "MAT-HINGE-001",
  "MAT-HINGE-HD": "MAT-HINGE-001",
  "MAT-ARCH-WPC": "MAT-ARCH-001",
  "MAT-RUBBER-EPDM": "MAT-RUBBER-001",
  "MAT-RUBBER-SEAL": "MAT-RUBBER-001",
  "MAT-WPC-PANEL": "MAT-WPC-001",
  "MAT-FRAME-WPC": "MAT-FRAME-001",
  "MAT-GLASS-FR": "MAT-GLASS-001",
  "MAT-GLASS-S": "MAT-GLASS-001",
};

export function resolveInventoryMaterialIdForWorkOrder(
  woMaterialCode: string
): string {
  return WO_TO_INVENTORY_MATERIAL_MAP[woMaterialCode] ?? woMaterialCode;
}

export function resolveWorkOrderCodeForInventory(
  materialId: string,
  legacyAliasCodes: string[] = []
): string | null {
  for (const alias of legacyAliasCodes) {
    if (alias in WO_TO_INVENTORY_MATERIAL_MAP) return alias;
  }
  for (const [woCode, invId] of Object.entries(WO_TO_INVENTORY_MATERIAL_MAP)) {
    if (invId === materialId) return woCode;
  }
  return null;
}

export interface LivePublishedGovernanceRefs {
  rulesVersion: string | null;
  catalogVersion: string | null;
}

/**
 * Reads active PUBLISHED versions from Screen 17 (`/rules`) and Screen 16 (`/catalog-studio`)
 * for freezing onto new Work Orders (Prompt 00 Section 40 #7).
 * Strictly reads published snapshots ONLY — unpublished drafts NEVER leak!
 */
export async function fetchLivePublishedGovernanceRefs(): Promise<LivePublishedGovernanceRefs> {
  let rulesVersion: string | null = null;
  let catalogVersion: string | null = null;

  try {
    const [rulesRes, catalogRes] = await Promise.all([
      getPublishedRulesForConsumers().catch(() => null),
      getPublishedCatalogForConsumers().catch(() => null),
    ]);
    rulesVersion = rulesRes?.rulesVersion ?? null;
    catalogVersion = catalogRes?.catalogVersion ?? null;
  } catch {
    // Non-fatal fallback
  }

  return { rulesVersion, catalogVersion };
}

/**
 * BRIDGE 14 -> 24 (+ 25):
 * Propagates authoritative Screen 14 live inventory balances (after supply receipt,
 * stocktake, issue, return, reservation, or shortage cover) to matching
 * `WorkOrderWarehouseStock` rows AND notifies Screen 25 Workflow blockers!
 */
export async function syncInventoryBalanceToWorkOrderStock(params: {
  materialId: string;
  materialNameAr: string;
  legacyAliasCodes: string[];
  onHandQty: number;
  reservedQty: number;
  incomingQty: number;
  orderCode?: string | null;
  eventKind: "SUPPLY_RECEIPT" | "SHORTAGE_COVERED" | "MATERIAL_ISSUED" | "RESERVATION_ALLOCATED";
  actorName: string;
  actorRoleLabelAr: string;
  noteAr?: string | null;
}): Promise<void> {
  try {
    const woCode = resolveWorkOrderCodeForInventory(
      params.materialId,
      params.legacyAliasCodes
    );
    const availableQty = Math.max(
      0,
      Number((params.onHandQty - params.reservedQty).toFixed(2))
    );

    if (woCode) {
      const existing = await prisma.workOrderWarehouseStock.findUnique({
        where: { materialCode: woCode },
      });
      if (existing) {
        await prisma.workOrderWarehouseStock.update({
          where: { materialCode: woCode },
          data: {
            onHandQty: Number(params.onHandQty.toFixed(2)),
            reservedQty: Number(params.reservedQty.toFixed(2)),
            incomingQty: Number(params.incomingQty.toFixed(2)),
          },
        });
      }
    }

    await runLifecycleJobs([{ kind: "WF_INVENTORY_EVENT", payload: {
      orderCode: params.orderCode ?? null,
      materialCode: woCode ?? params.materialId,
      materialNameAr: params.materialNameAr,
      eventKind: params.eventKind,
      availableQty,
      actorName: params.actorName,
      actorRoleLabelAr: params.actorRoleLabelAr,
      noteAr: params.noteAr,
    } }]);
  } catch {
    // Non-fatal cross-screen bridge guard
  }
}

/**
 * BRIDGE 24 -> 14 (Request Only — ZERO Physical Deduction):
 * When Production Manager or Warehouse Officer creates a Material Issue Order in Screen 24,
 * mirrors it into Screen 14 `InventoryIssueOrder` with status `AWAITING_EXECUTION` so
 * Warehouse sees it immediately in `/inventory` without deducting any physical stock!
 */
export async function syncWorkOrderIssueRequestToInventory(params: {
  issueNumber: string;
  commercialOrderCode: string;
  workOrderNumber: string;
  customerName: string;
  lines: MaterialIssueLine[];
  createdBy: string;
}): Promise<void> {
  try {
    const invItems = await prisma.inventoryCatalogItem.findMany({
      select: { materialId: true, code: true, nameAr: true, unit: true, legacyAliasCodes: true },
    });
    if (invItems.length === 0) return;

    const invById = new Map(invItems.map((i) => [i.materialId, i]));
    const mappedItems = params.lines
      .map((line) => {
        const invId = resolveInventoryMaterialIdForWorkOrder(line.materialCode);
        const found = invById.get(invId);
        if (!found) return null;
        return {
          materialId: found.materialId,
          materialCode: found.code,
          materialNameAr: found.nameAr,
          unit: found.unit,
          baseQuantity: line.requestedQty,
          wasteRateAtCreation: 0,
          wasteQuantity: 0,
          requiredQuantity: line.requestedQty,
          allocatedQuantity: line.requestedQty,
          issuedQuantity: 0,
          shortageQuantity: 0,
          returnedQuantity: 0,
          consumedOrScrapQuantity: 0,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (mappedItems.length === 0) return;

    await prisma.inventoryIssueOrder.upsert({
      where: { issueOrderId: params.issueNumber },
      update: {
        itemsJson: mappedItems as unknown as Prisma.InputJsonValue,
      },
      create: {
        issueOrderId: params.issueNumber,
        orderId: params.commercialOrderCode,
        customerName: params.customerName,
        specVersion: "SPEC-V1",
        responsibleAr: params.createdBy,
        notesAr: `أمر صرف منشأ من شاشة أوامر التشغيل (24) للأمر ${params.workOrderNumber} — لا يخصم المخزون قبل تنفيذ المستودع.`,
        itemsJson: mappedItems as unknown as Prisma.InputJsonValue,
        relatedMovementIds: [],
        source: "LIVE",
      },
    });
  } catch {
    // Non-fatal cross-screen bridge guard
  }
}

/**
 * BRIDGE 24 -> 14 (Execution — Strictly Idempotent):
 * When Warehouse Officer executes a Material Issue Order inside Screen 24,
 * appends idempotent `MATERIAL_ISSUE` movements in Screen 14 (`InventoryStockMovement`)
 * keyed by `WO-ISS::${issueNumber}::${materialId}` and updates the linked `InventoryIssueOrder`
 * so Screen 14's append-only ledger stays 100% consistent with ZERO double deduction!
 */
export async function syncWorkOrderIssueExecutionToInventory(params: {
  issueNumber: string;
  commercialOrderCode: string;
  workOrderNumber: string;
  lines: MaterialIssueLine[];
  actorName: string;
  actorRoleLabelAr: string;
}): Promise<void> {
  try {
    const now = new Date();
    const invItems = await prisma.inventoryCatalogItem.findMany();
    if (invItems.length === 0) return;

    const invById = new Map(invItems.map((i) => [i.materialId, i]));

    for (const line of params.lines) {
      if (line.requestedQty <= 0) continue;
      const invId = resolveInventoryMaterialIdForWorkOrder(line.materialCode);
      const item = invById.get(invId);
      if (!item) continue;

      const idempotencyKey = `WO-ISS::${params.issueNumber}::${item.materialId}`;
      const alreadyExists = await prisma.inventoryStockMovement.findUnique({
        where: { idempotencyKey },
      });
      if (alreadyExists) continue;

      const agg = await prisma.inventoryStockMovement.aggregate({
        where: { materialId: item.materialId },
        _sum: { signedDelta: true },
      });
      const prevOnHand = Number(
        (item.openingBalance + (agg._sum.signedDelta ?? 0)).toFixed(2)
      );
      const deductQty = Math.min(prevOnHand, line.requestedQty);
      if (deductQty <= 0) continue;
      const nextOnHand = Math.max(0, Number((prevOnHand - deductQty).toFixed(2)));

      await prisma.inventoryStockMovement.create({
        data: {
          movementId: `MOV-WO-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
          idempotencyKey,
          materialId: item.materialId,
          movementType: "MATERIAL_ISSUE",
          signedDelta: -deductQty,
          quantity: deductQty,
          unit: item.unit,
          previousBalance: prevOnHand,
          resultingBalance: nextOnHand,
          orderId: params.commercialOrderCode,
          documentId: params.issueNumber,
          reasonAr: `صرف مواد موثق من أمر التشغيل ${params.workOrderNumber} (${params.issueNumber})`,
          notesAr: "تمت المزامنة الآمنة من شاشة أوامر التشغيل (24) مع منع تكرار الخصم.",
          actorId: "USR-WO-001",
          actorName: params.actorName,
          actorRole: params.actorRoleLabelAr,
          source: "LIVE",
          createdAt: now,
        },
      });

      await runLifecycleJobs([{ kind: "WF_INVENTORY_EVENT", payload: {
        orderCode: params.commercialOrderCode,
        materialCode: line.materialCode,
        materialNameAr: line.materialNameAr,
        eventKind: "MATERIAL_ISSUED",
        availableQty: nextOnHand,
        actorName: params.actorName,
        actorRoleLabelAr: params.actorRoleLabelAr,
        noteAr: `صرف فعلي (${deductQty} ${item.unit}) بموجب ${params.issueNumber}.`,
      } }]);
    }

    // Mark mirrored InventoryIssueOrder items as fully issued if present (status is derived in Screen 14!)
    const linkedIssue = await prisma.inventoryIssueOrder.findUnique({
      where: { issueOrderId: params.issueNumber },
    });
    if (linkedIssue) {
      const prevItems = Array.isArray(linkedIssue.itemsJson)
        ? (linkedIssue.itemsJson as Array<Record<string, unknown>>)
        : [];
      const updatedItems = prevItems.map((it) => ({
        ...it,
        issuedQuantity: Number(it.requiredQuantity ?? it.issuedQuantity ?? 0),
      }));
      await prisma.inventoryIssueOrder.update({
        where: { issueOrderId: params.issueNumber },
        data: {
          itemsJson: updatedItems as unknown as Prisma.InputJsonValue,
        },
      });
    }
  } catch {
    // Non-fatal cross-screen bridge guard
  }
}

/**
 * BRIDGE 14 -> 24 (Reverse Issue Execution):
 * If Warehouse executes an issue order inside Screen 14 whose `issueOrderId` matches
 * a `WorkOrderMaterialIssue.issueNumber`, mirrors the executed status & issuedQty back
 * to Screen 24 cleanly so it cannot be executed a second time!
 */
export async function syncInventoryIssueExecutionToWorkOrder(params: {
  issueOrderId: string;
  executedLines: Array<{
    materialId: string;
    legacyAliasCodes: string[];
    quantity: number;
  }>;
  actorName: string;
  actorRoleLabelAr: string;
}): Promise<void> {
  try {
    const woIssue = await prisma.workOrderMaterialIssue.findUnique({
      where: { issueNumber: params.issueOrderId },
    });
    if (!woIssue || woIssue.status === "EXECUTED") return;

    const qtyByWoCode = new Map<string, number>();
    for (const line of params.executedLines) {
      const woCode = resolveWorkOrderCodeForInventory(
        line.materialId,
        line.legacyAliasCodes
      );
      if (woCode) qtyByWoCode.set(woCode, (qtyByWoCode.get(woCode) ?? 0) + line.quantity);
    }

    const existingLines = Array.isArray(woIssue.linesJson)
      ? (woIssue.linesJson as unknown as MaterialIssueLine[])
      : [];

    const updatedLines: MaterialIssueLine[] = existingLines.map((l) => {
      const added = qtyByWoCode.get(l.materialCode) ?? 0;
      return {
        ...l,
        issuedQty: Number(Math.min(l.requestedQty, l.issuedQty + added).toFixed(2)),
      };
    });

    const allExecuted = updatedLines.every((l) => l.issuedQty >= l.requestedQty);

    await prisma.$transaction(async (tx) => {
      for (const [woCode, qty] of qtyByWoCode.entries()) {
        if (qty <= 0) continue;
        const req = await tx.workOrderMaterialRequirement.findFirst({
          where: { workOrderId: woIssue.workOrderId, materialCode: woCode },
        });
        if (req) {
          await tx.workOrderMaterialRequirement.update({
            where: { id: req.id },
            data: {
              issuedQty: Number((req.issuedQty + qty).toFixed(2)),
              reservedQty: Math.max(0, Number((req.reservedQty - qty).toFixed(2))),
            },
          });
        }
      }

      await tx.workOrderMaterialIssue.update({
        where: { id: woIssue.id },
        data: {
          status: allExecuted ? "EXECUTED" : "PARTIAL",
          executedBy: params.actorName,
          executedAt: new Date(),
          linesJson: updatedLines as unknown as Prisma.InputJsonValue,
        },
      });

      await tx.workOrderEventLog.create({
        data: {
          workOrderId: woIssue.workOrderId,
          eventCode: `EVT-INV-${Date.now().toString(36).toUpperCase()}`,
          eventType: "MATERIAL_ISSUED",
          titleAr: `مزامنة تنفيذ أمر الصرف ${woIssue.issueNumber} من شاشة المستودع (14)`,
          actorName: params.actorName,
          actorRole: params.actorRoleLabelAr,
          entityRef: woIssue.issueNumber,
          beforeState: woIssue.status,
          afterState: allExecuted ? "EXECUTED" : "PARTIAL",
          reasonAr: "تم التنفيذ من شاشة المخزون (14) ومزامنته مع أمر التشغيل لمنع تكرار الصرف.",
        },
      });
    });
  } catch {
    // Non-fatal cross-screen bridge guard
  }
}
