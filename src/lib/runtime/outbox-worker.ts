/**
 * P1 background outbox worker.
 *
 * Retries due `PlatformSyncOutbox` jobs on a fixed interval inside the Node.js server
 * process, so failed cross-screen projections heal even when nobody opens a screen.
 * Safe to run on several instances at once: jobs are claimed with
 * `FOR UPDATE SKIP LOCKED`.
 *
 * - Enabled automatically in `NODE_ENV=production` (disable with SINDEAN_OUTBOX_WORKER=false).
 * - Interval: SINDEAN_OUTBOX_WORKER_INTERVAL_MS (default 30s, min 5s).
 */

const FLAG_FALSE = new Set(["0", "false", "no", "off"]);
const FLAG_TRUE = new Set(["1", "true", "yes", "on"]);

export function isOutboxWorkerEnabled(): boolean {
  const raw = (process.env.SINDEAN_OUTBOX_WORKER ?? "").trim().toLowerCase();
  if (FLAG_FALSE.has(raw)) return false;
  if (FLAG_TRUE.has(raw)) return true;
  return process.env.NODE_ENV === "production";
}

export function resolveOutboxWorkerIntervalMs(): number {
  const parsed = Number.parseInt(process.env.SINDEAN_OUTBOX_WORKER_INTERVAL_MS ?? "", 10);
  return Number.isFinite(parsed) ? Math.max(5_000, parsed) : 30_000;
}

const globalWorker = globalThis as unknown as { sindeanOutboxWorker?: NodeJS.Timeout };

export async function startOutboxWorker(): Promise<void> {
  if (globalWorker.sindeanOutboxWorker || !isOutboxWorkerEnabled()) return;

  // Load every module that registers outbox handlers before the first drain.
  await import("@/lib/db/payments-service");
  await import("@/lib/db/lifecycle-outbox");
  const { drainSyncOutbox } = await import("@/lib/db/sync-outbox");

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const result = await drainSyncOutbox({ limit: 100 });
      if (result.processed > 0) {
        console.info(JSON.stringify({ level: "info", event: "outbox_worker_tick", ...result }));
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "outbox_worker_tick_failed",
          error: err instanceof Error ? err.message.slice(0, 300) : String(err),
        })
      );
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), resolveOutboxWorkerIntervalMs());
  timer.unref?.();
  globalWorker.sindeanOutboxWorker = timer;
  console.info(
    JSON.stringify({
      level: "info",
      event: "outbox_worker_started",
      intervalMs: resolveOutboxWorkerIntervalMs(),
    })
  );
}
