import type { Prisma } from "@prisma/client";
import type { ApprovalOrderStatus } from "@/domain/approval/types";
import {
  syncApprovalStatusToOrders,
  syncApprovedOrderToDownstreamFactory,
  syncSubmittedOrderToLifecycle,
  syncWorkOrderLifecycleToProductionAndMes,
} from "./order-lifecycle-sync";
import {
  drainSyncOutbox,
  dispatchSyncJobs,
  enqueueSyncJob,
  registerSyncHandler,
  type DrainResult,
  type SyncJobKind,
} from "./sync-outbox";
import {
  syncApprovalTransitionToWorkflow,
  syncDeliveryEventToWorkflow,
  syncInventoryEventToWorkflow,
  syncRevisionEventToWorkflow,
  syncShopFloorDoorEventToWorkflow,
  syncWorkOrderEventToWorkflow,
} from "./workflow-lifecycle-bridge";

/**
 * P1 Outbox routing for the order-lifecycle & workflow bridges.
 *
 * Every cross-screen lifecycle propagation (Screens 04 → 05/06/07/08/24/10/MES and the
 * Screen 25 workflow mirror) is persisted as a `PlatformSyncOutbox` job before it runs:
 * a failing projection is retried with backoff instead of being silently swallowed
 * (workflow bridge) or turning an already-committed business change into a 500
 * (order lifecycle).
 */

type LcApprovalStatusPayload = { orderCode: string; nextStatus: ApprovalOrderStatus };
type LcApprovedDownstreamPayload = {
  order: Parameters<typeof syncApprovedOrderToDownstreamFactory>[0];
};

const LIFECYCLE_HANDLERS = {
  WF_APPROVAL_TRANSITION: (p: Parameters<typeof syncApprovalTransitionToWorkflow>[0]) =>
    syncApprovalTransitionToWorkflow(p),
  WF_WORK_ORDER_EVENT: (p: Parameters<typeof syncWorkOrderEventToWorkflow>[0]) =>
    syncWorkOrderEventToWorkflow(p),
  WF_SHOP_FLOOR_DOOR_EVENT: (p: Parameters<typeof syncShopFloorDoorEventToWorkflow>[0]) =>
    syncShopFloorDoorEventToWorkflow(p),
  WF_INVENTORY_EVENT: (p: Parameters<typeof syncInventoryEventToWorkflow>[0]) =>
    syncInventoryEventToWorkflow(p),
  WF_DELIVERY_EVENT: (p: Parameters<typeof syncDeliveryEventToWorkflow>[0]) =>
    syncDeliveryEventToWorkflow(p),
  WF_REVISION_EVENT: (p: Parameters<typeof syncRevisionEventToWorkflow>[0]) =>
    syncRevisionEventToWorkflow(p),
  LC_SUBMITTED_ORDER: (p: Parameters<typeof syncSubmittedOrderToLifecycle>[0]) =>
    syncSubmittedOrderToLifecycle(p),
  LC_APPROVAL_STATUS: (p: LcApprovalStatusPayload) =>
    syncApprovalStatusToOrders(p.orderCode, p.nextStatus),
  LC_APPROVED_DOWNSTREAM: (p: LcApprovedDownstreamPayload) =>
    syncApprovedOrderToDownstreamFactory(p.order),
  LC_WORK_ORDER_PRODUCTION: (
    p: Parameters<typeof syncWorkOrderLifecycleToProductionAndMes>[0]
  ) => syncWorkOrderLifecycleToProductionAndMes(p),
} satisfies Partial<Record<SyncJobKind, (payload: never) => Promise<unknown>>>;

type LifecycleKind = keyof typeof LIFECYCLE_HANDLERS;

export type LifecycleJob = {
  [K in LifecycleKind]: {
    kind: K;
    payload: Parameters<(typeof LIFECYCLE_HANDLERS)[K]>[0];
  };
}[LifecycleKind];

for (const [kind, handler] of Object.entries(LIFECYCLE_HANDLERS)) {
  registerSyncHandler(kind as SyncJobKind, async (payload) => {
    await (handler as (p: unknown) => Promise<unknown>)(payload);
  });
}

function toJob(job: LifecycleJob): { kind: SyncJobKind; payload: Record<string, unknown> } {
  return { kind: job.kind, payload: job.payload as unknown as Record<string, unknown> };
}

/** Durable dispatch for callers without an open transaction (persist → run → retry on failure). */
export async function runLifecycleJobs(jobs: LifecycleJob[]): Promise<DrainResult> {
  return dispatchSyncJobs(jobs.map(toJob));
}

/** Enqueue inside the caller's business transaction; drain the returned ids after commit. */
export async function enqueueLifecycleJobs(
  tx: Pick<Prisma.TransactionClient, "platformSyncOutbox">,
  jobs: LifecycleJob[]
): Promise<string[]> {
  const ids: string[] = [];
  for (const job of jobs) {
    const { kind, payload } = toJob(job);
    ids.push(await enqueueSyncJob(tx, kind, payload));
  }
  return ids;
}

/** Self-heal hook: retries any due lifecycle / workflow projection jobs. */
export async function drainLifecycleOutbox(limit = 20): Promise<DrainResult> {
  return drainSyncOutbox({ limit });
}
