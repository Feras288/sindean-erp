import { afterAll, describe, expect, it } from "vitest";
import { POST as submitOrderPost } from "@/app/api/order-review/submit/route";
import { GET as getOrders } from "@/app/api/orders/route";
import { GET as getOrderDetail } from "@/app/api/orders/[orderCode]/route";
import { GET as getApproval } from "@/app/api/approval/route";
import { POST as postApprovalAction } from "@/app/api/approval/actions/route";
import { GET as getDocuments } from "@/app/api/documents/route";
import { GET as getRevisions } from "@/app/api/revisions/route";
import {
  GET as getWorkOrders,
  POST as createWorkOrderPost,
} from "@/app/api/work-orders/route";
import { POST as postWorkOrderAction } from "@/app/api/work-orders/actions/route";
import { GET as getTrack } from "@/app/api/track/route";
import { computeOrderReviewSpecsFingerprint } from "@/domain/order-review/engine";
import { prisma } from "@/lib/db/prisma";
import type { ApprovalWorkspaceResponse } from "@/domain/approval/types";
import type { DocumentWorkspaceResponse } from "@/domain/documents/types";
import type { OrderReviewDraft } from "@/domain/order-review/types";
import type { ManagedOrderDto } from "@/domain/orders/types";
import type { RevisionsWorkspaceResponse } from "@/domain/revisions/types";
import type { WorkOrdersSnapshot } from "@/domain/work-orders/types";

describe("SINDEAN Unified Order Lifecycle Sync Bridge (04 -> 05 -> 06 -> 07 -> 08 -> 09 -> 24 -> MES/Track)", () => {
  let createdOrderCode: string | null = null;
  let createdWorkOrderNumber: string | null = null;

  afterAll(async () => {
    if (createdWorkOrderNumber) {
      await prisma.workOrder.deleteMany({
        where: { workOrderNumber: createdWorkOrderNumber },
      });
    }
    if (createdOrderCode) {
      await prisma.manufacturingOrder.deleteMany({
        where: { orderNumber: createdOrderCode },
      });
      await prisma.workOrderCatalogOrder.deleteMany({
        where: { orderCode: createdOrderCode },
      });
      await prisma.revisionOrderContext.deleteMany({
        where: { orderCode: createdOrderCode },
      });
      await prisma.orderDetailRecord.deleteMany({
        where: { orderCode: createdOrderCode },
      });
      await prisma.approvalOrderRecord.deleteMany({
        where: { orderCode: createdOrderCode },
      });
      await prisma.orderSubmission.deleteMany({
        where: { orderCode: createdOrderCode },
      });
    }
  });

  it("propagates a brand-new submitted order across ALL screens all the way to Released Production & Live MES Tracking", async () => {
    const draft: OrderReviewDraft = {
      schemaVersion: "1.0.0",
      draftId: `DRF-E2E-${Date.now()}`,
      updatedAt: new Date().toISOString(),
      isDatabaseDraft: false,
      isReferenceScenario: false,
      roleContext: "coordinator",
      customer: {
        id: "cust-e2e-lifecycle",
        name: "شركة المسار الموحد للمقاولات (اختبار دورة الحياة)",
        mobile: "0551239876",
        city: "الرياض",
        address: "حي الياسمين — شارع العليا",
      },
      distributorName: "البيع المباشر — المصنع",
      salesRepName: "خالد العتيبي",
      notes: "طلب اختبار دورة الحياة الكاملة من التكوين حتى الإنتاج",
      lines: [
        {
          lineId: "LN-01",
          quantity: 4,
          locationNote: "فلل الياسمين — غرف النوم",
          notes: "مقاسات قياسية متوافقة 100%",
          configuration: {
            leafType: "single",
            openingWidthMm: 900,
            openingHeightMm: 2100,
            wallThicknessMm: 150,
            model: "FLAT",
            color: "light_oak",
            hingeSide: "right",
            swingDirection: "push",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            lockType: "standard",
          },
        },
      ],
      attachments: [
        {
          id: "ATT-E2E-1",
          fileName: "yasmin-measurements.pdf",
          kind: "blueprint",
          sizeBytes: 245000,
          mimeType: "application/pdf",
          addedAt: new Date().toISOString(),
          note: "مخطط مقاسات معتمد",
          annotations: [],
          persistedLocallyOnly: true,
          hasLivePreview: false,
          reattachRequired: false,
        },
      ],
      payment: {
        method: "bank_transfer",
        amountSar: 3000,
        referenceCode: "TR-E2E-9901",
        repName: "",
        handoverDate: "",
        notes: "دفعة اختبارية",
        confirmedPaidHalala: 0,
        receipt: {
          fileName: "transfer-e2e.pdf",
          sizeBytes: 120000,
          mimeType: "application/pdf",
          uploadedAt: new Date().toISOString(),
          persistedLocallyOnly: true,
          hasLiveFile: false,
        },
      },
    };

    // 1. SUBMIT ORDER (Screen 04)
    const fp = computeOrderReviewSpecsFingerprint(draft);
    const submitRes = await submitOrderPost(
      new Request("http://localhost/api/order-review/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: `e2e-lifecycle-${Date.now()}`,
          draft,
          declarations: {
            reviewedDimensionsWithCustomer: true,
            reviewedColorsAndModels: true,
            acknowledgedActiveWarnings: true,
            specsFingerprint: fp,
          },
        }),
      })
    );
    expect(submitRes.status).toBe(201);
    const submitJson = (await submitRes.json()) as {
      submittedOrder: { orderId: string; status: string };
    };
    createdOrderCode = submitJson.submittedOrder.orderId;
    expect(createdOrderCode).toMatch(/^ORD-2026-\d{4}$/);
    expect(submitJson.submittedOrder.status).toBe("submitted");

    // 2. IMMEDIATELY VISIBLE IN SCREEN 05 (/orders), SCREEN 06 (/orders/[code]), AND SCREEN 07 (/approval)
    const ordersRes1 = await getOrders(new Request("http://localhost/api/orders"));
    const ordersJson1 = (await ordersRes1.json()) as { orders: ManagedOrderDto[] };
    expect(ordersJson1.orders.find((o) => o.orderCode === createdOrderCode)?.status).toBe(
      "SUBMITTED"
    );

    const detailRes1 = await getOrderDetail(
      new Request(`http://localhost/api/orders/${createdOrderCode}`),
      { params: Promise.resolve({ orderCode: createdOrderCode }) }
    );
    expect(detailRes1.status).toBe(200);
    const detailJson1 = (await detailRes1.json()) as {
      order: {
        orderCode: string;
        status: string;
        approvedSpec: { activeVersion: { versionId: string } };
      };
    };
    expect(detailJson1.order.status).toBe("SUBMITTED");
    expect(detailJson1.order.approvedSpec.activeVersion.versionId).toBe(
      "UNAPPROVED-DRAFT"
    );

    const apprGet1 = await getApproval(
      new Request("http://localhost/api/approval?role=coordinator")
    );
    const apprJson1 = (await apprGet1.json()) as ApprovalWorkspaceResponse;
    expect(apprJson1.orders.some((o) => o.orderCode === createdOrderCode)).toBe(true);

    // 2B. SELF-HEALING RECONCILIATION CHECK: even if ApprovalOrderRecord & OrderDetailRecord were cleared,
    // reading /api/approval & /api/orders/[code] MUST automatically rehydrate from OrderSubmission!
    await prisma.approvalOrderRecord.deleteMany({ where: { orderCode: createdOrderCode } });
    await prisma.orderDetailRecord.deleteMany({ where: { orderCode: createdOrderCode } });

    const apprHealedRes = await getApproval(
      new Request("http://localhost/api/approval?role=coordinator")
    );
    const apprHealedJson = (await apprHealedRes.json()) as ApprovalWorkspaceResponse;
    expect(apprHealedJson.orders.some((o) => o.orderCode === createdOrderCode)).toBe(true);

    const detailHealedRes = await getOrderDetail(
      new Request(`http://localhost/api/orders/${createdOrderCode}`),
      { params: Promise.resolve({ orderCode: createdOrderCode }) }
    );
    expect(detailHealedRes.status).toBe(200);

    // 3. REVIEW -> FORWARD -> APPROVE IN SCREEN 07 (/approval)
    const startRes = await postApprovalAction(
      new Request("http://localhost/api/approval/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "START_REVIEW",
          role: "coordinator",
          orderCode: createdOrderCode,
        }),
      })
    );
    expect(startRes.status).toBe(200);

    const fwdRes = await postApprovalAction(
      new Request("http://localhost/api/approval/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "FORWARD_TO_APPROVAL",
          role: "coordinator",
          orderCode: createdOrderCode,
          coordinatorNoteForManagerAr: "المقاسات والمواصفات مطابقة وجاهزة للاعتماد.",
        }),
      })
    );
    expect(fwdRes.status).toBe(200);

    const approveRes = await postApprovalAction(
      new Request("http://localhost/api/approval/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE_ORDER",
          role: "factory_manager",
          orderCode: createdOrderCode,
          withShortage: true,
          warningsAcknowledged: true,
          shortageAcknowledged: true,
        }),
      })
    );
    expect(approveRes.status).toBe(200);

    // 4. VERIFY INSTANT PROPAGATION TO SCREEN 05, 06, 08, 09, AND 24!
    const ordersRes2 = await getOrders(new Request("http://localhost/api/orders"));
    const ordersJson2 = (await ordersRes2.json()) as { orders: ManagedOrderDto[] };
    expect(ordersJson2.orders.find((o) => o.orderCode === createdOrderCode)?.status).toBe(
      "APPROVED"
    );

    const docsRes = await getDocuments(
      new Request(
        `http://localhost/api/documents?orderId=${createdOrderCode}&role=factory_manager`
      )
    );
    expect(docsRes.status).toBe(200);
    const docsJson = (await docsRes.json()) as DocumentWorkspaceResponse;
    expect(docsJson.activeOrder.orderCode).toBe(createdOrderCode);
    expect(docsJson.activeOrder.snapshots[0]?.doors).toHaveLength(4);
    expect(docsJson.activeOrder.snapshots[0]?.doors[0]?.qrSvg).toContain("<svg");

    const revRes = await getRevisions(
      new Request(`http://localhost/api/revisions?orderId=${createdOrderCode}`)
    );
    expect(revRes.status).toBe(200);
    const revJson = (await revRes.json()) as RevisionsWorkspaceResponse;
    expect(revJson.order.orderCode).toBe(createdOrderCode);
    expect(revJson.order.doors).toHaveLength(4);

    const woGet1 = await getWorkOrders(
      new Request("http://localhost/api/work-orders")
    );
    const woJson1 = (await woGet1.json()) as WorkOrdersSnapshot;
    const eligibleOrder = woJson1.catalogOrders.find(
      (c) => c.orderCode === createdOrderCode
    );
    expect(eligibleOrder).toBeTruthy();
    expect(eligibleOrder?.approvalStatus).toBe("APPROVED");
    expect(eligibleOrder?.doors).toHaveLength(4);

    // 5. CREATE WORK ORDER -> RESERVE MATERIALS -> RELEASE TO PRODUCTION (Screen 24)
    const now = new Date();
    const nextWeek = new Date(now.getTime() + 7 * 86_400_000);
    const createWoRes = await createWorkOrderPost(
      new Request("http://localhost/api/work-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "production_manager",
          commercialOrderCode: createdOrderCode,
          selectedDoorCodes: eligibleOrder!.doors.map((d) => d.doorCode),
          priority: "high",
          plannedStartAt: now.toISOString(),
          plannedCompletionAt: nextWeek.toISOString(),
          productionManagerName: "م. راشد القحطاني",
          notes: "أمر تشغيل اختبار دورة الحياة الكاملة",
        }),
      })
    );
    expect(createWoRes.status).toBe(201);
    const createWoJson = (await createWoRes.json()) as {
      snapshot: WorkOrdersSnapshot;
      createdWorkOrderId?: string;
    };
    const newWo = createWoJson.snapshot.workOrders.find(
      (w) => w.commercialOrderCode === createdOrderCode
    );
    expect(newWo).toBeTruthy();
    createdWorkOrderNumber = newWo!.workOrderNumber;
    const newWoId = newWo!.id;

    // Reserve materials (does NOT deduct physical stock)
    const reserveRes = await postWorkOrderAction(
      new Request("http://localhost/api/work-orders/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESERVE_MATERIALS",
          role: "production_manager",
          workOrderId: newWoId,
        }),
      })
    );
    expect(reserveRes.status).toBe(200);

    // Release Work Order to Shop Floor
    const releaseRes = await postWorkOrderAction(
      new Request("http://localhost/api/work-orders/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RELEASE_WORK_ORDER",
          role: "production_manager",
          workOrderId: newWoId,
        }),
      })
    );
    expect(releaseRes.status).toBe(200);

    // 6. VERIFY ORDER IS NOW IN_PRODUCTION EVERYWHERE + LIVE TRACKABLE ON /track & /admin/mes!
    const ordersRes3 = await getOrders(new Request("http://localhost/api/orders"));
    const ordersJson3 = (await ordersRes3.json()) as { orders: ManagedOrderDto[] };
    expect(ordersJson3.orders.find((o) => o.orderCode === createdOrderCode)?.status).toBe(
      "IN_PRODUCTION"
    );

    const trackRes = await getTrack(
      new Request(`http://localhost/api/track?code=${createdOrderCode}`)
    );
    expect(trackRes.status).toBe(200);
    const trackJson = (await trackRes.json()) as {
      ok: boolean;
      tracking: {
        orderNumber: string;
        totalDoors: number;
        batches: Array<{ batchCode: string; qrSerial: string; currentStage: string }>;
      };
    };
    expect(trackJson.ok).toBe(true);
    expect(trackJson.tracking.orderNumber).toBe(createdOrderCode);
    expect(trackJson.tracking.totalDoors).toBe(4);
    expect(trackJson.tracking.batches[0]?.batchCode).toBe(createdWorkOrderNumber);
    expect(trackJson.tracking.batches[0]?.qrSerial).not.toContain("WO-WO-");
    expect(trackJson.tracking.batches[0]?.qrSerial).toMatch(/^SINDEAN-WO-\d{4}-/);
    expect(trackJson.tracking.batches[0]?.currentStage).toBe("EXTRUSION");
  });
});
