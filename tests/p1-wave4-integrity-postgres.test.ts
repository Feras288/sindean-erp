import { afterAll, describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { POST as orderDetailActionPost } from "@/app/api/orders/[orderCode]/actions/route";
import { executePaymentsAction, PaymentsServiceError } from "@/lib/db/payments-service";
import { prisma } from "@/lib/db/prisma";
import {
  computeRetryDelayMs,
  drainSyncOutbox,
  enqueueSyncJob,
  registerSyncHandler,
  type SyncJobKind,
} from "@/lib/db/sync-outbox";

/**
 * P1 Wave 4 integrity suite:
 *   - Transactional outbox for finance → cross-screen projections (no silent drift)
 *   - Payment allocations restricted to the same billing party / sales-rep scope
 *   - Delivery permits: cancelled history preserved, one ACTIVE permit per order
 */

const TEST_KIND = "TEST_P1_OUTBOX" as SyncJobKind;
const PERMIT_ORDER = "ORD-2026-P1W4";

async function resetFinanceAndOrder360() {
  await executePaymentsAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  await orderDetailActionPost(
    new Request("http://localhost/api/orders/ORD-2026-0042/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "RESET_ORDER_360", role: "factory_manager" }),
    }),
    { params: Promise.resolve({ orderCode: "ORD-2026-0042" }) }
  );
}

describe("P1 Wave 4 — outbox, allocation scope & permit history (PostgreSQL)", () => {
  afterAll(async () => {
    await prisma.platformSyncOutbox.deleteMany({ where: { kind: TEST_KIND } });
    await prisma.deliveryPermitRecord.deleteMany({ where: { orderCode: PERMIT_ORDER } });
    await resetFinanceAndOrder360();
    await prisma.$disconnect();
  });

  it("outbox jobs are atomic with the business transaction (rolled back together)", async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await enqueueSyncJob(tx, TEST_KIND, { probe: "rollback" });
        throw new Error("business write failed");
      })
    ).rejects.toThrow("business write failed");

    const leaked = await prisma.platformSyncOutbox.count({
      where: { kind: TEST_KIND, payloadJson: { path: ["probe"], equals: "rollback" } },
    });
    expect(leaked).toBe(0);
  });

  it("failed projections are retried with backoff instead of being swallowed", async () => {
    let shouldFail = true;
    const seen: string[] = [];
    registerSyncHandler(TEST_KIND, async (payload, jobId) => {
      seen.push(jobId);
      if (shouldFail) throw new Error("downstream projection unavailable");
      expect((payload as { probe: string }).probe).toBe("retry");
    });

    const jobId = await prisma.$transaction((tx) =>
      enqueueSyncJob(tx, TEST_KIND, { probe: "retry" })
    );

    const first = await drainSyncOutbox({ ids: [jobId] });
    expect(first).toEqual({ processed: 1, succeeded: 0, failed: 1 });
    const pending = await prisma.platformSyncOutbox.findUniqueOrThrow({ where: { id: jobId } });
    expect(pending.status).toBe("PENDING");
    expect(pending.attempts).toBe(1);
    expect(pending.lastError).toContain("downstream projection unavailable");
    expect(pending.availableAt.getTime()).toBeGreaterThan(Date.now());

    // Not due yet → not picked up again
    expect((await drainSyncOutbox({ ids: [jobId] })).processed).toBe(0);

    // Becomes due → retried → succeeds
    shouldFail = false;
    await prisma.platformSyncOutbox.update({
      where: { id: jobId },
      data: { availableAt: new Date(Date.now() - 1000) },
    });
    const second = await drainSyncOutbox({ ids: [jobId] });
    expect(second).toEqual({ processed: 1, succeeded: 1, failed: 0 });
    const done = await prisma.platformSyncOutbox.findUniqueOrThrow({ where: { id: jobId } });
    expect(done.status).toBe("DONE");
    expect(done.attempts).toBe(2);
    expect(seen).toEqual([jobId, jobId]);

    expect(computeRetryDelayMs(1)).toBe(10_000);
    expect(computeRetryDelayMs(3)).toBe(40_000);
    expect(computeRetryDelayMs(50)).toBe(60 * 60_000);
  });

  it("recording a payment commits its Screen 06 projection through the outbox (ledger and projection agree)", async () => {
    await resetFinanceAndOrder360();
    const before = await prisma.platformSyncOutbox.count({
      where: { kind: { in: ["FINANCE_ORDER_FINANCIALS", "FINANCE_PORTAL_DECISION"] } },
    });

    const res = await executePaymentsAction({
      action: "RECORD_PAYMENT",
      role: "finance_officer",
      orderCode: "ORD-2026-0042",
      amountMinor: 123_400,
      method: "BANK_TRANSFER",
      reference: "P1W4-OUTBOX-REF",
      idempotencyKey: `p1w4-outbox-${Date.now()}`,
    });
    const paymentId = res.meta?.paymentId as string;
    expect(paymentId).toBeTruthy();

    const jobs = await prisma.platformSyncOutbox.findMany({
      where: { kind: { in: ["FINANCE_ORDER_FINANCIALS", "FINANCE_PORTAL_DECISION"] } },
      orderBy: { createdAt: "desc" },
      take: 2,
    });
    expect(
      (await prisma.platformSyncOutbox.count({
        where: { kind: { in: ["FINANCE_ORDER_FINANCIALS", "FINANCE_PORTAL_DECISION"] } },
      })) - before
    ).toBe(2);
    expect(jobs.every((j) => j.status === "DONE")).toBe(true);

    const detail = await prisma.orderDetailRecord.findUniqueOrThrow({
      where: { orderCode: "ORD-2026-0042" },
    });
    const projected = (detail.paymentsJson as Array<{ paymentRef: string; status: string }>).find(
      (p) => p.paymentRef === paymentId
    );
    // Pending stays pending in the projection — never counted as confirmed
    expect(projected?.status).toBe("PENDING_VERIFICATION");
    await resetFinanceAndOrder360();
  });

  it("a payment can only be allocated to orders of the SAME billing party", async () => {
    // ORD-2026-0042 (BP-CUST-RAYYAN) → ORD-2026-0046 (BP-CUST-OMRAN) must be refused
    await expect(
      executePaymentsAction({
        action: "RECORD_PAYMENT",
        role: "finance_officer",
        orderCode: "ORD-2026-0042",
        amountMinor: 200_000,
        method: "BANK_TRANSFER",
        reference: "P1W4-CROSS-PAYER",
        allocations: [
          { orderCode: "ORD-2026-0042", amountMinor: 100_000 },
          { orderCode: "ORD-2026-0046", amountMinor: 100_000 },
        ],
      })
    ).rejects.toMatchObject({ code: "ALLOCATION_PAYER_MISMATCH", statusCode: 409 });

    const leaked = await prisma.financePaymentRecord.count({
      where: { reference: "P1W4-CROSS-PAYER" },
    });
    expect(leaked).toBe(0);

    // Same billing party (BP-CUST-NOKHBA: ORD-2026-0059 + ORD-2026-0065) remains allowed
    const ok = await executePaymentsAction({
      action: "RECORD_PAYMENT",
      role: "finance_officer",
      orderCode: "ORD-2026-0059",
      amountMinor: 200_000,
      method: "BANK_TRANSFER",
      reference: "P1W4-SAME-PAYER",
      allocations: [
        { orderCode: "ORD-2026-0059", amountMinor: 100_000 },
        { orderCode: "ORD-2026-0065", amountMinor: 100_000 },
      ],
    });
    expect(ok.meta?.paymentId).toBeTruthy();
    await resetFinanceAndOrder360();
  });

  it("a sales rep cannot allocate a payment onto another rep's order", async () => {
    let caught: unknown = null;
    try {
      await executePaymentsAction(
        {
          action: "RECORD_PAYMENT",
          role: "sales_rep",
          orderCode: "ORD-2026-0059",
          amountMinor: 50_000,
          method: "CASH_WITH_REP",
          reference: "P1W4-REP-SCOPE",
          allocations: [{ orderCode: "ORD-2026-0065", amountMinor: 50_000 }],
        },
        { salesRepId: "rep-saad", actorName: "سعد" }
      );
      // Allowed: both orders belong to rep-saad and the same billing party
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeNull();

    await expect(
      executePaymentsAction(
        {
          action: "RECORD_PAYMENT",
          role: "sales_rep",
          orderCode: "ORD-2026-0042",
          amountMinor: 50_000,
          method: "CASH_WITH_REP",
          reference: "P1W4-REP-SCOPE-2",
        },
        { salesRepId: "rep-saad", actorName: "سعد" }
      )
    ).rejects.toBeInstanceOf(PaymentsServiceError);
    await resetFinanceAndOrder360();
  });

  it("delivery permits: cancelled history is preserved and only ONE active permit per order can exist", async () => {
    const base = {
      orderCode: PERMIT_ORDER,
      customerName: "عميل اختبار",
      billingPartyName: "عميل اختبار",
      city: "الرياض",
      siteAddress: "موقع اختبار",
      recipientContactName: "مستلم",
      totalDoors: 1,
      doorCodesJson: ["DR-P1W4-01"] as Prisma.InputJsonValue,
      scannedDoorCodesJson: [] as Prisma.InputJsonValue,
      approvedTotalHalala: 100_000,
      confirmedPaidHalalaSnapshot: 100_000,
      issuedBy: "اختبار",
      issuedByRole: "اختبار",
      podPhotoMetadataJson: Prisma.JsonNull,
      source: "LIVE",
    };
    await prisma.deliveryPermitRecord.create({
      data: { ...base, permitCode: "DP-P1W4-1", status: "CANCELLED" },
    });
    await prisma.deliveryPermitRecord.create({
      data: { ...base, permitCode: "DP-P1W4-2", status: "CANCELLED" },
    });
    await prisma.deliveryPermitRecord.create({
      data: { ...base, permitCode: "DP-P1W4-3", status: "PERMIT_ISSUED" },
    });

    await expect(
      prisma.deliveryPermitRecord.create({
        data: { ...base, permitCode: "DP-P1W4-4", status: "PERMIT_ISSUED" },
      })
    ).rejects.toMatchObject({ code: "P2002" });

    const all = await prisma.deliveryPermitRecord.findMany({
      where: { orderCode: PERMIT_ORDER },
      select: { status: true },
    });
    expect(all.filter((p) => p.status === "CANCELLED")).toHaveLength(2);
    expect(all.filter((p) => p.status !== "CANCELLED")).toHaveLength(1);
  });
});
