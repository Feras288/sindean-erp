import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * P1 Transactional Outbox for cross-screen projections.
 *
 * Domain services write the authoritative change AND an outbox job inside the SAME
 * `prisma.$transaction`, so a committed business change can never "forget" its
 * downstream projections (Screen 05/06/09/20/24/25/02). After commit the job is
 * dispatched immediately (same request, same UX as before); if a projection fails it is
 * NOT swallowed — the job stays pending and is retried with exponential backoff by any
 * later `drainSyncOutbox()` call, and terminal failures remain visible as `FAILED` rows
 * (reported by `/api/health/ready`).
 *
 * Handlers are registered by the owning service module (no import cycles) and MUST be
 * idempotent: they can run more than once for the same job.
 */

export type SyncJobKind =
  // Screen 15 finance projections
  | "FINANCE_ORDER_FINANCIALS"
  | "FINANCE_PORTAL_DECISION"
  | "FINANCE_PORTAL_REVISION_TOTAL"
  // Screen 25 workflow lifecycle bridge
  | "WF_APPROVAL_TRANSITION"
  | "WF_WORK_ORDER_EVENT"
  | "WF_SHOP_FLOOR_DOOR_EVENT"
  | "WF_INVENTORY_EVENT"
  | "WF_DELIVERY_EVENT"
  | "WF_REVISION_EVENT"
  // Order lifecycle (Screens 04 → 05/06/07/08/24/10/MES)
  | "LC_SUBMITTED_ORDER"
  | "LC_APPROVAL_STATUS"
  | "LC_APPROVED_DOWNSTREAM"
  | "LC_WORK_ORDER_PRODUCTION";

export type SyncJobHandler = (payload: unknown, jobId: string) => Promise<void>;

export const SYNC_OUTBOX_MAX_ATTEMPTS = 6;
const BASE_RETRY_MS = 10_000;
const STALE_LOCK_MINUTES = 5;

const handlers = new Map<SyncJobKind, SyncJobHandler>();

export function registerSyncHandler(kind: SyncJobKind, handler: SyncJobHandler): void {
  handlers.set(kind, handler);
}

/**
 * Strict-sync context: true while an outbox job handler is running. Bridge modules that
 * historically swallowed their own errors ("non-fatal soft sync") rethrow inside this
 * context so the dispatcher can schedule a retry instead of losing the projection.
 */
const strictSyncContext = new AsyncLocalStorage<{ jobId: string; seq: number }>();

export function isStrictSyncContext(): boolean {
  return strictSyncContext.getStore() !== undefined;
}

/**
 * Deterministic idempotency token for writes made inside an outbox job: `<jobId>#<n>`
 * where n is the call order within the handler. A retried job replays the same code path
 * and therefore produces the same tokens, so dedupe-keyed upserts never duplicate rows.
 * Returns `null` outside a job.
 */
export function nextStrictSyncDedupeToken(): string | null {
  const store = strictSyncContext.getStore();
  if (!store) return null;
  store.seq += 1;
  return `${store.jobId}#${store.seq}`;
}

type OutboxClient = Pick<Prisma.TransactionClient, "platformSyncOutbox">;

/** Enqueue a projection job inside the caller's transaction. Returns the job id. */
export async function enqueueSyncJob(
  tx: OutboxClient,
  kind: SyncJobKind,
  payload: Record<string, unknown>
): Promise<string> {
  const row = await tx.platformSyncOutbox.create({
    data: {
      kind,
      // JSON round-trip normalizes Date objects to ISO strings deterministically.
      payloadJson: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  return row.id;
}

export function computeRetryDelayMs(attempts: number): number {
  return Math.min(60 * 60_000, BASE_RETRY_MS * 2 ** Math.max(0, attempts - 1));
}

export interface DrainResult {
  processed: number;
  succeeded: number;
  failed: number;
}

interface ClaimedRow {
  id: string;
  kind: string;
  payloadJson: unknown;
  attempts: number;
}

/**
 * Claims and runs due jobs (`FOR UPDATE SKIP LOCKED`, safe across concurrent
 * workers/instances). Pass `ids` to run the jobs just committed by the current request.
 */
export async function drainSyncOutbox(
  options: { ids?: string[]; limit?: number } = {}
): Promise<DrainResult> {
  const limit = Math.max(1, Math.min(options.limit ?? 50, 500));
  if (options.ids && options.ids.length === 0) {
    return { processed: 0, succeeded: 0, failed: 0 };
  }
  const idFilter =
    options.ids && options.ids.length > 0
      ? Prisma.sql`AND "id" IN (${Prisma.join(options.ids)})`
      : Prisma.empty;
  // Only claim kinds this process can execute (handlers register lazily per module), so a
  // worker never burns retry attempts on jobs owned by a module it has not loaded.
  const registeredKinds = [...handlers.keys()];
  if (registeredKinds.length === 0) {
    return { processed: 0, succeeded: 0, failed: 0 };
  }
  const kindFilter = Prisma.sql`AND "kind" IN (${Prisma.join(registeredKinds)})`;

  const claimed = await prisma.$queryRaw<ClaimedRow[]>`
    UPDATE "PlatformSyncOutbox"
       SET "status" = 'PROCESSING',
           "attempts" = "attempts" + 1,
           "lockedAt" = NOW()
     WHERE "id" IN (
       SELECT "id" FROM "PlatformSyncOutbox"
        WHERE (
               ("status" = 'PENDING' AND "availableAt" <= NOW())
            OR ("status" = 'PROCESSING' AND "lockedAt" < NOW() - (${STALE_LOCK_MINUTES} * INTERVAL '1 minute'))
              )
          ${idFilter}
          ${kindFilter}
        ORDER BY "createdAt"
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
     )
     RETURNING "id", "kind", "payloadJson", "attempts"`;

  let succeeded = 0;
  let failed = 0;

  for (const job of claimed) {
    const handler = handlers.get(job.kind as SyncJobKind);
    try {
      if (!handler) throw new Error(`No sync handler registered for kind ${job.kind}`);
      await strictSyncContext.run({ jobId: job.id, seq: 0 }, () =>
        handler(job.payloadJson, job.id)
      );
      await prisma.platformSyncOutbox.update({
        where: { id: job.id },
        data: { status: "DONE", processedAt: new Date(), lockedAt: null, lastError: null },
      });
      succeeded += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      const terminal = job.attempts >= SYNC_OUTBOX_MAX_ATTEMPTS;
      console.error(
        JSON.stringify({
          level: "error",
          event: "sync_outbox_job_failed",
          jobId: job.id,
          kind: job.kind,
          attempts: job.attempts,
          terminal,
          error: message.slice(0, 300),
        })
      );
      await prisma.platformSyncOutbox.update({
        where: { id: job.id },
        data: {
          status: terminal ? "FAILED" : "PENDING",
          lockedAt: null,
          lastError: message.slice(0, 1000),
          availableAt: new Date(Date.now() + computeRetryDelayMs(job.attempts)),
        },
      });
    }
  }

  return { processed: claimed.length, succeeded, failed };
}

/** Operational backlog counters (no business data). */
export async function getSyncOutboxBacklog(): Promise<{ pending: number; failed: number }> {
  const [pending, failed] = await Promise.all([
    prisma.platformSyncOutbox.count({ where: { status: { in: ["PENDING", "PROCESSING"] } } }),
    prisma.platformSyncOutbox.count({ where: { status: "FAILED" } }),
  ]);
  return { pending, failed };
}

/**
 * Durable dispatch for callers WITHOUT an open business transaction: persists the jobs
 * (so a failure is retried later rather than lost) and runs them immediately.
 * Callers that DO hold a transaction should use `enqueueSyncJob(tx, ...)` + drain instead.
 */
export async function dispatchSyncJobs(
  jobs: Array<{ kind: SyncJobKind; payload: Record<string, unknown> }>
): Promise<DrainResult> {
  if (jobs.length === 0) return { processed: 0, succeeded: 0, failed: 0 };
  const ids = await prisma.$transaction(async (tx) => {
    const created: string[] = [];
    for (const job of jobs) created.push(await enqueueSyncJob(tx, job.kind, job.payload));
    return created;
  });
  return drainSyncOutbox({ ids });
}

/** Restores Date fields serialized as ISO strings inside job payloads. */
export function reviveDates<T extends Record<string, unknown>>(
  payload: unknown,
  keys: Array<keyof T & string>
): T {
  const obj = { ...(payload as Record<string, unknown>) };
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === "string") obj[key] = new Date(v);
  }
  return obj as T;
}
