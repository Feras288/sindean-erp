import { afterAll, describe, expect, it } from "vitest";
import { GET as orderReviewGet } from "@/app/api/order-review/route";
import { POST as orderReviewSubmitPost } from "@/app/api/order-review/submit/route";
import { computeOrderReviewSpecsFingerprint } from "@/domain/order-review/engine";
import {
  buildReferenceDemoDraft,
  getOrderReviewScenario,
} from "@/domain/order-review/scenarios";
import type {
  OrderReviewBootstrapPayload,
  SubmittedOrderContract,
} from "@/domain/order-review/types";
import { prisma } from "@/lib/db/prisma";

const createdIdempotencyKeys: string[] = [];

async function callSubmit(body: Record<string, unknown>) {
  const res = await orderReviewSubmitPost(
    new Request("http://localhost:3000/api/order-review/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
  return { status: res.status, json: await res.json() };
}

describe("SINDEAN Order Review (/order-review) — PostgreSQL API & Submission Invariants", () => {
  afterAll(async () => {
    if (createdIdempotencyKeys.length > 0) {
      const createdSubs = await prisma.orderSubmission.findMany({
        where: { idempotencyKey: { in: createdIdempotencyKeys } },
        select: { orderCode: true },
      });
      const nonCanonicalCodes = createdSubs
        .map((s) => s.orderCode)
        .filter((c) => c !== "ORD-2026-0042");

      if (nonCanonicalCodes.length > 0) {
        await prisma.portalOrderRecord.deleteMany({
          where: { orderCode: { in: nonCanonicalCodes }, source: "LIVE" },
        });
        await prisma.approvalOrderRecord.deleteMany({
          where: { orderCode: { in: nonCanonicalCodes } },
        });
        await prisma.orderDetailRecord.deleteMany({
          where: { orderCode: { in: nonCanonicalCodes } },
        });
        const wfInstances = await prisma.workflowInstance.findMany({
          where: { commercialOrderId: { in: nonCanonicalCodes }, source: "LIVE" },
          select: { workflowInstanceId: true },
        });
        if (wfInstances.length > 0) {
          await prisma.workflowDependency.deleteMany({
            where: {
              workflowInstanceId: {
                in: wfInstances.map((w) => w.workflowInstanceId),
              },
            },
          });
        }
        await prisma.workflowInstance.deleteMany({
          where: { commercialOrderId: { in: nonCanonicalCodes }, source: "LIVE" },
        });
      }

      await prisma.orderSubmission.deleteMany({
        where: { idempotencyKey: { in: createdIdempotencyKeys } },
      });
    }
    await prisma.$disconnect();
  });

  it("bootstraps standalone reference ORD-2026-0042 draft via GET /api/order-review", async () => {
    const res = await orderReviewGet(
      new Request("http://localhost:3000/api/order-review?role=distributor")
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as OrderReviewBootstrapPayload;
    expect(body.initialDraft.isReferenceScenario).toBe(true);
    expect(body.initialDraft.referenceOrderCode).toBe("ORD-2026-0042");
    expect(body.initialDraft.lines).toHaveLength(3);
  });

  it("rejects submission on server when declarations are missing, width is 1300mm, or simulated failure is active", async () => {
    const draft = buildReferenceDemoDraft("distributor");
    const fp = computeOrderReviewSpecsFingerprint(draft);

    // 1. Missing declarations -> 400
    const missingDecl = await callSubmit({
      draft,
      declarations: {
        reviewedDimensionsWithCustomer: false,
        reviewedColorsAndModels: false,
        acknowledgedActiveWarnings: false,
        specsFingerprint: fp,
      },
      idempotencyKey: `TEST-BAD-DECL-${Date.now()}`,
    });
    expect(missingDecl.status).toBe(400);

    // 2. Blocking 1300mm width -> 400
    const badWidth = getOrderReviewScenario("blocking_width_error").buildDraft("distributor");
    const widthRes = await callSubmit({
      draft: badWidth,
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        specsFingerprint: computeOrderReviewSpecsFingerprint(badWidth),
      },
      idempotencyKey: `TEST-BAD-WIDTH-${Date.now()}`,
    });
    expect(widthRes.status).toBe(400);

    // 3. Simulated failure (Scenario 7) -> 503 with zero DB persistence!
    const failKey = `TEST-SIM-FAIL-${Date.now()}`;
    const failRes = await callSubmit({
      draft,
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        specsFingerprint: fp,
      },
      idempotencyKey: failKey,
      simulateFailure: true,
    });
    expect(failRes.status).toBe(503);
    const shouldNotExist = await prisma.orderSubmission.findUnique({
      where: { idempotencyKey: failKey },
    });
    expect(shouldNotExist).toBeNull();
  });

  it("persists reference ORD-2026-0042 as SUBMITTED (confirmedPaid=0), prevents duplicate submit (409), and issues unique codes for new drafts", async () => {
    // 1. Submit canonical reference ORD-2026-0042 with cash_with_rep deposit
    const refDraft = buildReferenceDemoDraft("distributor");
    refDraft.payment = {
      ...refDraft.payment,
      amountSar: 5000,
      method: "cash_with_rep",
      repName: "خالد العتيبي",
    };
    const refFp = computeOrderReviewSpecsFingerprint(refDraft);
    const refKey = `TEST-REF-0042-${Date.now()}`;
    createdIdempotencyKeys.push(refKey);

    const refRes = await callSubmit({
      draft: refDraft,
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        specsFingerprint: refFp,
      },
      idempotencyKey: refKey,
    });

    expect(refRes.status).toBe(201);
    const subRef = refRes.json.submittedOrder as SubmittedOrderContract;
    expect(subRef.orderId).toBe("ORD-2026-0042");
    expect(subRef.status).toBe("submitted"); // NEVER approved or in_production!
    expect(subRef.pricingSummary.recordedDepositHalala).toBe(500000);
    expect(subRef.pricingSummary.confirmedPaidHalala).toBe(0);
    expect(subRef.pricingSummary.confirmedUnpaidBalanceHalala).toBe(
      subRef.pricingSummary.grandTotalHalala
    );

    // 2. Duplicate submit with same idempotencyKey -> 409 Conflict!
    const dupRes = await callSubmit({
      draft: refDraft,
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        specsFingerprint: refFp,
      },
      idempotencyKey: refKey,
    });
    expect(dupRes.status).toBe(409);

    // 3. New non-reference draft MUST get a unique code != ORD-2026-0042!
    const newDraft = getOrderReviewScenario("cash_with_rep").buildDraft("sales_rep");
    const newFp = computeOrderReviewSpecsFingerprint(newDraft);
    const newKey = `TEST-NEW-ORD-${Date.now()}`;
    createdIdempotencyKeys.push(newKey);

    const newRes = await callSubmit({
      draft: newDraft,
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        specsFingerprint: newFp,
      },
      idempotencyKey: newKey,
    });
    expect(newRes.status).toBe(201);
    const subNew = newRes.json.submittedOrder as SubmittedOrderContract;
    expect(subNew.orderId).not.toBe("ORD-2026-0042");
    expect(subNew.orderId).toMatch(/^ORD-2026-\d{4}$/);
  });
});
