import { afterAll, describe, expect, it } from "vitest";
import { resolveAuditWindowSinceIso } from "@/domain/audit/engine";
import { getAuditWorkspace } from "@/lib/db/audit-service";
import { prisma } from "@/lib/db/prisma";
import { getWorkflowWorkspace } from "@/lib/db/workflow-service";
import {
  isOutboxWorkerEnabled,
  resolveOutboxWorkerIntervalMs,
} from "@/lib/runtime/outbox-worker";

/**
 * P1 Wave 6 — bounded payloads for unbounded histories:
 *   - Audit ledger: keyset-paginated server window (no full-table load)
 *   - Workflow control tower: long-closed orders archived out of the live payload
 *   - Background outbox worker configuration
 */

describe("P1 Wave 6 — scalability (PostgreSQL)", () => {
  const restoreInstances: Array<{ id: string; status: string; latestEventAt: Date }> = [];

  afterAll(async () => {
    for (const r of restoreInstances) {
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: r.id },
        data: { overallStatus: r.status, latestEventAt: r.latestEventAt },
      });
    }
    await prisma.$disconnect();
  });

  it("audit: keyset pagination returns bounded, non-overlapping, strictly older pages with exact SQL totals", async () => {
    // Warm-up: the first workspace call ingests live events left by earlier suites.
    await getAuditWorkspace("factory_manager", { limit: 1 });
    const total = await prisma.centralAuditEvent.count();
    expect(total).toBeGreaterThan(60);

    const first = await getAuditWorkspace("factory_manager", { limit: 50 });
    expect(first.events.length).toBe(50);
    expect(first.window?.hasMore).toBe(true);
    expect(first.window?.olderCursor).toBeTruthy();
    expect(first.liveSyncMeta.totalStoredEvents).toBe(total);

    const second = await getAuditWorkspace("factory_manager", {
      limit: 50,
      beforeCursor: first.window!.olderCursor,
    });
    const firstIds = new Set(first.events.map((e) => e.eventId));
    expect(second.events.every((e) => !firstIds.has(e.eventId))).toBe(true);

    const oldestFirst = first.events.reduce((min, e) =>
      Date.parse(e.occurredAt) < Date.parse(min.occurredAt) ? e : min
    );
    for (const e of second.events) {
      const older =
        Date.parse(e.occurredAt) < Date.parse(oldestFirst.occurredAt) ||
        (Date.parse(e.occurredAt) === Date.parse(oldestFirst.occurredAt) &&
          e.sequenceNo < oldestFirst.sequenceNo);
      expect(older).toBe(true);
    }

    // Paging through everything yields every stored event exactly once
    const seen = new Set<string>();
    let cursor: string | null = null;
    for (let guard = 0; guard < 100; guard += 1) {
      const page = await getAuditWorkspace("factory_manager", { limit: 100, beforeCursor: cursor });
      page.events.forEach((e) => seen.add(e.eventId));
      if (!page.window?.hasMore) break;
      cursor = page.window.olderCursor;
    }
    expect(seen.size).toBe(total);
  });

  it("audit: period window and order focus are applied server-side", async () => {
    const sinceIso = resolveAuditWindowSinceIso({
      preset: "last_7d",
      referenceNowIso: new Date().toISOString(),
    });
    expect(sinceIso).toBeTruthy();
    const windowed = await getAuditWorkspace("factory_manager", { sinceIso });
    expect(windowed.window?.sinceIso).toBe(sinceIso);
    for (const e of windowed.events) {
      expect(Date.parse(e.occurredAt)).toBeGreaterThanOrEqual(Date.parse(sinceIso!));
    }
    expect(resolveAuditWindowSinceIso({ preset: "all", referenceNowIso: new Date().toISOString() })).toBeNull();

    const focused = await getAuditWorkspace("factory_manager", {
      relatedOrderId: "ORD-2026-0042",
    });
    expect(focused.events.length).toBeGreaterThan(0);
    for (const e of focused.events) {
      expect(e.relatedOrderId === "ORD-2026-0042" || e.entityId === "ORD-2026-0042").toBe(true);
    }
  });

  it("workflow: long-closed orders leave the live tower (and their child rows), but stay reachable by deep link", async () => {
    const target = await prisma.workflowInstance.findFirstOrThrow({
      where: { commercialOrderId: { not: "ORD-2026-0042" } },
      orderBy: { latestEventAt: "desc" },
    });
    restoreInstances.push({
      id: target.workflowInstanceId,
      status: target.overallStatus,
      latestEventAt: target.latestEventAt,
    });
    await prisma.workflowInstance.update({
      where: { workflowInstanceId: target.workflowInstanceId },
      data: {
        overallStatus: "DELIVERED",
        latestEventAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
      },
    });

    const live = await getWorkflowWorkspace("factory_manager");
    expect(live.instances.some((i) => i.workflowInstanceId === target.workflowInstanceId)).toBe(false);
    expect(live.tasks.some((t) => t.workflowInstanceId === target.workflowInstanceId)).toBe(false);
    expect(live.blockers.some((b) => b.workflowInstanceId === target.workflowInstanceId)).toBe(false);
    expect(live.historyWindow?.archivedClosedInstances).toBeGreaterThanOrEqual(1);
    // Open canonical order is always present
    expect(live.instances.some((i) => i.commercialOrderId === "ORD-2026-0042")).toBe(true);

    const deepLinked = await getWorkflowWorkspace("factory_manager", {
      focusOrderCode: target.commercialOrderId,
    });
    expect(
      deepLinked.instances.some((i) => i.workflowInstanceId === target.workflowInstanceId)
    ).toBe(true);
  });

  it("background outbox worker: on in production by default, configurable, never below 5s", () => {
    const env = process.env as Record<string, string | undefined>;
    const prev = {
      NODE_ENV: env.NODE_ENV,
      W: env.SINDEAN_OUTBOX_WORKER,
      I: env.SINDEAN_OUTBOX_WORKER_INTERVAL_MS,
    };
    try {
      delete env.SINDEAN_OUTBOX_WORKER;
      env.NODE_ENV = "test";
      expect(isOutboxWorkerEnabled()).toBe(false);
      env.NODE_ENV = "production";
      expect(isOutboxWorkerEnabled()).toBe(true);
      env.SINDEAN_OUTBOX_WORKER = "false";
      expect(isOutboxWorkerEnabled()).toBe(false);

      delete env.SINDEAN_OUTBOX_WORKER_INTERVAL_MS;
      expect(resolveOutboxWorkerIntervalMs()).toBe(30_000);
      env.SINDEAN_OUTBOX_WORKER_INTERVAL_MS = "1000";
      expect(resolveOutboxWorkerIntervalMs()).toBe(5_000);
    } finally {
      env.NODE_ENV = prev.NODE_ENV;
      if (prev.W === undefined) delete env.SINDEAN_OUTBOX_WORKER;
      else env.SINDEAN_OUTBOX_WORKER = prev.W;
      if (prev.I === undefined) delete env.SINDEAN_OUTBOX_WORKER_INTERVAL_MS;
      else env.SINDEAN_OUTBOX_WORKER_INTERVAL_MS = prev.I;
    }
  });
});
