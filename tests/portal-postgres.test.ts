import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getPortalWorkspaceRoute } from "@/app/api/portal/route";
import { POST as postPortalActionRoute } from "@/app/api/portal/actions/route";
import { GET as getPortalOrderRoute } from "@/app/api/portal/orders/[orderCode]/route";
import { GET as getPortalExportRoute } from "@/app/api/portal/export/route";
import type {
  PortalExportPayload,
  PortalWorkspaceResponse,
} from "@/domain/portal/types";
import { prisma } from "@/lib/db/prisma";

async function callPortalAction(body: Record<string, unknown>) {
  const req = new Request("http://localhost:3000/api/portal/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const res = await postPortalActionRoute(req);
  const data = (await res.json()) as {
    workspace?: PortalWorkspaceResponse;
    messageAr?: string;
    error?: string;
    code?: string;
    meta?: Record<string, unknown>;
  };
  return { status: res.status, data };
}

describe("Screen 20 — Dealer & Customer Portal PostgreSQL API Integration", () => {
  const liveDraftIds: string[] = [];
  const livePaymentIds: string[] = [];
  const liveTicketIds: string[] = [];

  beforeAll(async () => {
    await callPortalAction({
      action: "DEMO_RESET_PORTAL",
      role: "distributor",
      userId: "USR-DIST-001",
    });
  });

  afterAll(async () => {
    if (liveTicketIds.length > 0) {
      await prisma.portalSupportTicket.deleteMany({
        where: { ticketId: { in: liveTicketIds } },
      });
    }
    if (livePaymentIds.length > 0) {
      await prisma.portalPaymentRecord.deleteMany({
        where: { paymentId: { in: livePaymentIds } },
      });
    }
    if (liveDraftIds.length > 0) {
      await prisma.portalOrderDraft.deleteMany({
        where: { draftId: { in: liveDraftIds } },
      });
      await prisma.configuratorDraft.deleteMany({
        where: { draftCode: { in: liveDraftIds } },
      });
    }
    await callPortalAction({
      action: "DEMO_RESET_PORTAL",
      role: "distributor",
      userId: "USR-DIST-001",
    });
  });

  it("enforces strict account isolation across Distributor, Direct Customer, and Customer-via-Distributor (Scenarios 1, 2, 4, 5, 12, 16, 22)", async () => {
    // 1. Distributor (BP-DIST-MODERN)
    const distRes = await getPortalWorkspaceRoute(
      new Request("http://localhost:3000/api/portal?role=distributor")
    );
    expect(distRes.status).toBe(200);
    const dist = (await distRes.json()) as PortalWorkspaceResponse;
    expect(dist.linkedAccount.displayName).toContain("معرض الأبواب الحديثة");

    const distOrderIds = dist.orders.map((o) => o.orderId);
    expect(distOrderIds).toContain("ORD-2026-0042");
    expect(distOrderIds).toContain("ORD-2026-0039");
    expect(distOrderIds).toContain("ORD-2026-0061");
    // Must NEVER see Direct-Customer-only or Out-of-Scope orders!
    expect(distOrderIds).not.toContain("ORD-2026-0067");
    expect(distOrderIds).not.toContain("ORD-2026-0076");
    expect(distOrderIds).not.toContain("ORD-2026-0058");

    // Canonical ORD-2026-0042 progress: 7/12 = 58.3%, NOT fully ready
    const ord42 = dist.orders.find((o) => o.orderId === "ORD-2026-0042")!;
    expect(ord42.progress.totalDoors).toBe(12);
    expect(ord42.progress.readyDoors).toBe(7);
    expect(ord42.progress.readinessPct).toBe(58.3);
    expect(ord42.progress.isFullyReady).toBe(false);

    // Mandatory ORD-2026-0039 correction order & notification
    const ord39 = dist.orders.find((o) => o.orderId === "ORD-2026-0039")!;
    expect(ord39.orderStatus).toBe("CORRECTION_REQUIRED");
    expect(ord39.correctionDetails?.items.length).toBeGreaterThanOrEqual(2);
    expect(
      dist.notifications.some(
        (n) =>
          n.orderCode === "ORD-2026-0039" && n.titleAr.includes("يحتاج تصحيحاً")
      )
    ).toBe(true);

    // Ready & Unpaid order ORD-2026-0061 (Scenario 16)
    const ord61 = dist.orders.find((o) => o.orderId === "ORD-2026-0061")!;
    expect(ord61.progress.isFullyReady).toBe(true);
    expect(ord61.unpaidBalanceMinor).toBe(600000);
    expect(ord61.orderStatus).not.toBe("DELIVERED");
    expect(ord61.deliveryConditionNoticeAr).toBeTruthy();

    // Distributor statement ONLY sums orders billed to BP-DIST-MODERN (never duplicates ORD-2026-0042 billed to customer!)
    expect(
      dist.statement.orders.some((o) => o.orderCode === "ORD-2026-0042")
    ).toBe(false);
    expect(
      dist.statement.orders.some((o) => o.orderCode === "ORD-2026-0061")
    ).toBe(true);

    // 2. Direct Customer (BP-CUST-RAYYAN)
    const custRes = await getPortalWorkspaceRoute(
      new Request("http://localhost:3000/api/portal?role=customer")
    );
    expect(custRes.status).toBe(200);
    const cust = (await custRes.json()) as PortalWorkspaceResponse;
    expect(cust.linkedAccount.displayName).toBe("مؤسسة الريان للمقاولات");
    const custOrderIds = cust.orders.map((o) => o.orderId);
    expect(custOrderIds).toContain("ORD-2026-0042");
    expect(custOrderIds).toContain("ORD-2026-0067");
    expect(custOrderIds).not.toContain("ORD-2026-0039");
    expect(custOrderIds).not.toContain("ORD-2026-0061");
    expect(custOrderIds).not.toContain("ORD-2026-0058");

    // 3. Customer-via-Distributor (BP-CUST-BAINA) MUST NOT see distributor statement or owe distributor balance!
    const bainaRes = await getPortalWorkspaceRoute(
      new Request(
        "http://localhost:3000/api/portal?role=customer&userId=USR-CUST-002"
      )
    );
    expect(bainaRes.status).toBe(200);
    const baina = (await bainaRes.json()) as PortalWorkspaceResponse;
    expect(baina.orders.map((o) => o.orderId)).toEqual(["ORD-2026-0061"]);
    expect(baina.statement.isAvailableForAccount).toBe(false);
    expect(baina.orders[0]?.canViewFinancials).toBe(false);

    // 4. Scenario 22: Out-of-scope single-order access MUST return 403!
    const forbidden1 = await getPortalOrderRoute(
      new Request(
        "http://localhost:3000/api/portal/orders/ORD-2026-0058?role=distributor"
      ),
      { params: Promise.resolve({ orderCode: "ORD-2026-0058" }) }
    );
    expect(forbidden1.status).toBe(403);

    const forbidden2 = await getPortalOrderRoute(
      new Request(
        "http://localhost:3000/api/portal/orders/ORD-2026-0039?role=customer"
      ),
      { params: Promise.resolve({ orderCode: "ORD-2026-0039" }) }
    );
    expect(forbidden2.status).toBe(403);
  });

  it("returns strictly binary finish availability without leaking stock balances (Scenarios 10 & 11)", async () => {
    const res = await getPortalWorkspaceRoute(
      new Request("http://localhost:3000/api/portal?role=distributor")
    );
    const ws = (await res.json()) as PortalWorkspaceResponse;
    const snow = ws.finishes.find((f) => f.finishId === "snow_white")!;
    const walnut = ws.finishes.find((f) => f.finishId === "dark_walnut")!;

    expect(snow.externallyAvailable).toBe(true);
    expect(snow.availabilityLabelAr).toBe("متوفر");
    expect(walnut.externallyAvailable).toBe(false);
    expect(walnut.availabilityLabelAr).toBe("غير متوفر حالياً");

    // Ensure ZERO internal inventory keys exist anywhere on finish objects
    const rawStr = JSON.stringify(ws.finishes);
    expect(rawStr).not.toContain("onHand");
    expect(rawStr).not.toContain("reservedQty");
    expect(rawStr).not.toContain("reorderPoint");
    expect(rawStr).not.toContain("customerAvailabilityThreshold");
  });

  it("handles drafts, template reuse validation & outdated template guard (Scenarios 7, 8, 9)", async () => {
    // Scenario 7: Rename draft updates updatedAt without approving
    const renameRes = await callPortalAction({
      action: "SAVE_DRAFT",
      role: "distributor",
      userId: "USR-DIST-001",
      draftId: "DFT-PORTAL-2001",
      title: "مشروع شقق الروضة — نسخة محدثة",
      configuration: {
        modelCode: "FLAT",
        finishCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        quantity: 8,
        lockType: "privacy",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "push",
      },
    });
    expect(renameRes.status).toBe(200);
    expect(
      renameRes.data.workspace?.drafts.find(
        (d) => d.draftId === "DFT-PORTAL-2001"
      )?.title
    ).toBe("مشروع شقق الروضة — نسخة محدثة");

    // Scenario 9: Outdated template TPL-PORTAL-04 (GLASS-S + dark_walnut) MUST be blocked as-is!
    const blockedTpl = await callPortalAction({
      action: "CREATE_DRAFT_FROM_TEMPLATE",
      role: "distributor",
      userId: "USR-DIST-001",
      templateId: "TPL-PORTAL-04",
    });
    expect(blockedTpl.status).toBe(400);
    expect(blockedTpl.data.code).toBe("TEMPLATE_VALIDATION_BLOCKED");

    // Scenario 8 + 9 resolution: Using valid alternative finish creates a draft & keeps original template intact!
    const okTpl = await callPortalAction({
      action: "CREATE_DRAFT_FROM_TEMPLATE",
      role: "distributor",
      userId: "USR-DIST-001",
      templateId: "TPL-PORTAL-04",
      overrideFinishCode: "snow_white",
      quantity: 3,
    });
    expect(okTpl.status).toBe(200);
    const createdDraftId = String(okTpl.data.meta?.draftId ?? "");
    expect(createdDraftId).toBeTruthy();
    liveDraftIds.push(createdDraftId);
    expect(
      okTpl.data.workspace?.savedTemplates.some(
        (t) => t.templateId === "TPL-PORTAL-04"
      )
    ).toBe(true);
  });

  it("enforces pending payment rules, blocks self-confirmation with 403, and updates balance on demo imported confirmation (Scenarios 13, 14, 15)", async () => {
    // Baseline unpaid balance on ORD-2026-0074
    const beforeRes = await getPortalWorkspaceRoute(
      new Request("http://localhost:3000/api/portal?role=distributor")
    );
    const beforeWs = (await beforeRes.json()) as PortalWorkspaceResponse;
    const ord74Before = beforeWs.orders.find(
      (o) => o.orderId === "ORD-2026-0074"
    )!;
    const unpaidBefore = ord74Before.unpaidBalanceMinor!;

    // Scenario 14: Bank transfer without receipt MUST fail with 400
    const noReceipt = await callPortalAction({
      action: "REGISTER_PAYMENT",
      role: "distributor",
      userId: "USR-DIST-001",
      orderCode: "ORD-2026-0074",
      amountMinor: 200000,
      method: "BANK_TRANSFER",
      reference: "SNB-TEST-NORECEIPT",
      paidAt: "2026-11-25T10:00:00Z",
      receiptFile: null,
    });
    expect(noReceipt.status).toBe(400);

    // Scenario 13: Valid payment with receipt registers as PENDING_CONFIRMATION & DOES NOT reduce unpaidBalance!
    const reg = await callPortalAction({
      action: "REGISTER_PAYMENT",
      role: "distributor",
      userId: "USR-DIST-001",
      orderCode: "ORD-2026-0074",
      amountMinor: 200000,
      method: "BANK_TRANSFER",
      reference: "SNB-TEST-740200",
      paidAt: "2026-11-25T10:00:00Z",
      receiptFile: {
        fileName: "transfer-740200.png",
        mimeType: "image/png",
        sizeBytes: 12000,
        previewDataUrl: null,
      },
    });
    expect(reg.status).toBe(200);
    const newPayId = String(reg.data.meta?.paymentId ?? "");
    livePaymentIds.push(newPayId);
    const ord74AfterReg = reg.data.workspace!.orders.find(
      (o) => o.orderId === "ORD-2026-0074"
    )!;
    expect(ord74AfterReg.unpaidBalanceMinor).toBe(unpaidBefore); // Unchanged!
    expect(ord74AfterReg.pendingPaidMinor).toBe(200000);

    // External self-confirmation MUST return 403!
    const selfConfirm = await callPortalAction({
      action: "CONFIRM_PAYMENT_SELF",
      role: "distributor",
      userId: "USR-DIST-001",
      targetId: newPayId,
    });
    expect(selfConfirm.status).toBe(403);

    // Scenario 15: Demo imported finance confirmation updates balance atomically & blocks double confirmation (409)
    const demoConfirm = await callPortalAction({
      action: "DEMO_SIMULATE_IMPORT_PAYMENT_CONFIRMATION",
      role: "distributor",
      userId: "USR-DIST-001",
      paymentId: newPayId,
    });
    expect(demoConfirm.status).toBe(200);
    const ord74AfterConfirm = demoConfirm.data.workspace!.orders.find(
      (o) => o.orderId === "ORD-2026-0074"
    )!;
    expect(ord74AfterConfirm.unpaidBalanceMinor).toBe(unpaidBefore - 200000);

    const doubleConfirm = await callPortalAction({
      action: "DEMO_SIMULATE_IMPORT_PAYMENT_CONFIRMATION",
      role: "distributor",
      userId: "USR-DIST-001",
      paymentId: newPayId,
    });
    expect(doubleConfirm.status).toBe(409);
  });

  it("handles support tickets without mutating production & notification reads without executing corrections (Scenarios 17–21, 23, 24)", async () => {
    // Scenario 18: Empty description blocked
    const badTk = await callPortalAction({
      action: "SUBMIT_SUPPORT_TICKET",
      role: "distributor",
      userId: "USR-DIST-001",
      orderCode: "ORD-2026-0042",
      category: "MANUFACTURING_COMPLAINT",
      title: "ملاحظة على باب",
      description: "",
    });
    expect(badTk.status).toBe(400);

    // Scenario 17 & 20: Submitting ticket does NOT change ORD-2026-0042 door states!
    const okTk = await callPortalAction({
      action: "SUBMIT_SUPPORT_TICKET",
      role: "distributor",
      userId: "USR-DIST-001",
      orderCode: "ORD-2026-0042",
      category: "GENERAL_NOTE",
      title: "استفسار حول موعد تسليم الدفعة الأولى",
      description: "نرجو التأكد من إمكانية جدولة استلام الدفعة فور جاهزية كافة الأبواب.",
      attachments: [
        {
          fileName: "site-door.jpg",
          mimeType: "image/jpeg",
          sizeBytes: 24500,
          previewDataUrl: null,
        },
      ],
    });
    expect(okTk.status).toBe(200);
    const newTkId = String(okTk.data.meta?.ticketId ?? "");
    liveTicketIds.push(newTkId);
    const ord42AfterTk = okTk.data.workspace!.orders.find(
      (o) => o.orderId === "ORD-2026-0042"
    )!;
    expect(ord42AfterTk.progress.readyDoors).toBe(7);

    // Scenario 19: Update ticket preserves original createdAt
    const origCreatedAt = okTk.data.workspace!.supportTickets.find(
      (t) => t.ticketId === newTkId
    )!.createdAt;
    const updTk = await callPortalAction({
      action: "DEMO_SIMULATE_TICKET_UPDATE",
      role: "distributor",
      userId: "USR-DIST-001",
      ticketId: newTkId,
      nextStatus: "IN_REVIEW",
    });
    expect(updTk.status).toBe(200);
    const updatedTk = updTk.data.workspace!.supportTickets.find(
      (t) => t.ticketId === newTkId
    )!;
    expect(updatedTk.status).toBe("IN_REVIEW");
    expect(updatedTk.createdAt).toBe(origCreatedAt);

    // Scenario 21: Reading ORD-2026-0039 notification marks readAt ONLY (order stays CORRECTION_REQUIRED)
    const readRes = await callPortalAction({
      action: "MARK_NOTIFICATION_READ",
      role: "distributor",
      userId: "USR-DIST-001",
      notificationId: "PNTF-DIST-001",
    });
    expect(readRes.status).toBe(200);
    expect(
      readRes.data.workspace!.notifications.find(
        (n) => n.notificationId === "PNTF-DIST-001"
      )?.readAt
    ).toBeTruthy();
    expect(
      readRes.data.workspace!.orders.find((o) => o.orderId === "ORD-2026-0039")
        ?.orderStatus
    ).toBe("CORRECTION_REQUIRED");

    // Scenario 23 & 24: Export JSON is strictly scoped & zero-secret; re-importing skips duplicates cleanly!
    const expRes = await getPortalExportRoute(
      new Request(
        "http://localhost:3000/api/portal/export?role=distributor&scope=FULL_ACCOUNT"
      )
    );
    expect(expRes.status).toBe(200);
    const expPayload = (await expRes.json()) as PortalExportPayload;
    const expStr = JSON.stringify(expPayload);
    expect(expStr).not.toContain("ORD-2026-0058");
    expect(expStr).not.toContain("ORD-2026-0067");
    expect(expStr).not.toContain("passwordHash");
    expect(expStr).not.toContain("onHand");

    const reimport = await callPortalAction({
      action: "IMPORT_PORTAL_JSON",
      role: "distributor",
      userId: "USR-DIST-001",
      rawJson: expStr,
      confirmApply: true,
    });
    expect(reimport.status).toBe(200);
    const summary = reimport.data.meta?.summary as Record<string, number>;
    expect(summary.newDraftsCount).toBe(0);
    expect(summary.newPaymentsCount).toBe(0);
    expect(summary.newTicketsCount).toBe(0);
  });
});
