import { afterAll, describe, expect, it } from "vitest";
import { POST as approvalActionPost } from "@/app/api/approval/actions/route";
import { runLifecycleJobs } from "@/lib/db/lifecycle-outbox";
import { prisma } from "@/lib/db/prisma";
import {
  drainSyncOutbox,
  isStrictSyncContext,
  nextStrictSyncDedupeToken,
  type SyncJobKind,
} from "@/lib/db/sync-outbox";
import { syncDeliveryEventToWorkflow } from "@/lib/db/workflow-lifecycle-bridge";

/**
 * P1 Wave 5 — order-lifecycle & workflow bridges routed through the durable outbox.
 */

const UNREGISTERED = "UNREGISTERED_TEST_KIND" as SyncJobKind;

function approvalAction(body: Record<string, unknown>) {
  return approvalActionPost(
    new Request("http://localhost/api/approval/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("P1 Wave 5 — lifecycle & workflow outbox (PostgreSQL)", () => {
  afterAll(async () => {
    await prisma.platformSyncOutbox.deleteMany({
      where: {
        OR: [
          { kind: UNREGISTERED },
          { kind: "WF_DELIVERY_EVENT", payloadJson: { path: ["permitCode"], equals: "DP-P1W5-BAD" } },
        ],
      },
    });
    await approvalAction({ action: "RESET_APPROVAL_DEMO", role: "factory_manager" });
    await prisma.$disconnect();
  });

  it("approval commits its downstream + workflow jobs atomically and runs them (Screens 05/08/24/25)", async () => {
    expect((await approvalAction({ action: "RESET_APPROVAL_DEMO", role: "factory_manager" })).status).toBe(200);
    const since = new Date();

    const res = await approvalAction({
      action: "APPROVE_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0051",
      withShortage: true,
      shortageAcknowledged: true,
      shortageHandlingNoteAr: "اختبار Outbox الموجة 5",
    });
    expect(res.status).toBe(200);

    const jobs = await prisma.platformSyncOutbox.findMany({
      where: {
        createdAt: { gte: since },
        kind: { in: ["LC_APPROVED_DOWNSTREAM", "WF_APPROVAL_TRANSITION"] },
      },
    });
    const kinds = jobs.map((j) => j.kind).sort();
    expect(kinds).toEqual(["LC_APPROVED_DOWNSTREAM", "WF_APPROVAL_TRANSITION"]);
    expect(jobs.every((j) => j.status === "DONE")).toBe(true);

    // Downstream projection actually landed (Screen 24 work-order catalog)
    const catalog = await prisma.workOrderCatalogOrder.findFirst({
      where: { orderCode: "ORD-2026-0051" },
    });
    expect(catalog).toBeTruthy();
  });

  it("a failing workflow projection is retried (strict in the outbox) but stays soft for legacy direct callers", async () => {
    const badPayload = {
      orderCode: 12345 as unknown as string, // invalid type → Prisma validation error
      permitCode: "DP-P1W5-BAD",
      eventKind: "PERMIT_ISSUED" as const,
      actorName: "اختبار",
      actorRoleLabelAr: "اختبار",
    };

    // Legacy direct call: historical "non-fatal" behavior preserved (no throw)
    expect(isStrictSyncContext()).toBe(false);
    await expect(syncDeliveryEventToWorkflow(badPayload)).resolves.toBeUndefined();

    // Through the outbox: failure is surfaced, recorded, and scheduled for retry
    const result = await runLifecycleJobs([{ kind: "WF_DELIVERY_EVENT", payload: badPayload }]);
    expect(result).toEqual({ processed: 1, succeeded: 0, failed: 1 });
    const job = await prisma.platformSyncOutbox.findFirstOrThrow({
      where: { kind: "WF_DELIVERY_EVENT", payloadJson: { path: ["permitCode"], equals: "DP-P1W5-BAD" } },
    });
    expect(job.status).toBe("PENDING");
    expect(job.attempts).toBe(1);
    expect(job.lastError).toBeTruthy();
  });

  it("the dispatcher never burns attempts on job kinds this process cannot execute", async () => {
    const row = await prisma.platformSyncOutbox.create({
      data: { kind: UNREGISTERED, payloadJson: { probe: true } },
    });
    await drainSyncOutbox({ limit: 500 });
    const after = await prisma.platformSyncOutbox.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.status).toBe("PENDING");
    expect(after.attempts).toBe(0);
  });

  it("dedupe tokens exist only inside outbox jobs (deterministic per job and call order)", () => {
    expect(nextStrictSyncDedupeToken()).toBeNull();
  });
});
