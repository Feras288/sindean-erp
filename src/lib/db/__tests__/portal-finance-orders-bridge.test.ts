import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ApprovalOrderDto } from "@/domain/approval/types";
import { computePaymentsModel } from "@/domain/payments/engine";
import type { SubmittedOrderContract } from "@/domain/order-review/types";
import { executePaymentsAction, getPaymentsWorkspace } from "../payments-service";
import {
  syncApprovalDecisionToPortal,
  syncDeliveryMilestoneToPortal,
  syncQualityPassToPortal,
  syncSubmittedOrderToPortal,
} from "../portal-finance-orders-bridge";
import { executePortalAction, getPortalWorkspace } from "../portal-service";
import { prisma } from "../prisma";

describe("SINDEAN Bidirectional Live Sync — Portal (20) <-> Finance (15) <-> Orders/Approval/QC/Delivery", () => {
  const createdPortalPaymentIds: string[] = [];
  const createdFinancePaymentIds: string[] = [];
  const syntheticOrderCode = "ORD-2026-9951";

  beforeAll(async () => {
    await executePaymentsAction({
      action: "RESET_DEMO_DATA",
      role: "finance_officer",
    });
    await executePortalAction({
      action: "DEMO_RESET_PORTAL",
      role: "distributor",
      userId: "USR-DIST-001",
    });
  });

  afterAll(async () => {
    await prisma.portalNotification.deleteMany({
      where: {
        OR: [
          { orderCode: syntheticOrderCode },
          { notificationId: { startsWith: "PNTF-FIN-" } },
        ],
      },
    });
    await prisma.portalOrderRecord.deleteMany({
      where: { orderCode: syntheticOrderCode },
    });
    if (createdPortalPaymentIds.length > 0) {
      await prisma.portalPaymentRecord.deleteMany({
        where: { paymentId: { in: createdPortalPaymentIds } },
      });
    }
    if (createdFinancePaymentIds.length > 0) {
      await prisma.commsBusinessEvent.deleteMany({
        where: { entityId: { in: createdFinancePaymentIds } },
      });
      await prisma.financePaymentAllocation.deleteMany({
        where: { paymentId: { in: createdFinancePaymentIds } },
      });
      await prisma.financeAuditEvent.deleteMany({
        where: { paymentId: { in: createdFinancePaymentIds } },
      });
      await prisma.financePaymentRecord.deleteMany({
        where: { paymentId: { in: createdFinancePaymentIds } },
      });
    }
    await executePaymentsAction({
      action: "RESET_DEMO_DATA",
      role: "finance_officer",
    });
    await executePortalAction({
      action: "DEMO_RESET_PORTAL",
      role: "distributor",
      userId: "USR-DIST-001",
    });
  });

  it("propagates Portal REGISTER_PAYMENT -> Finance PENDING_CONFIRMATION -> Finance CONFIRM_PAYMENT -> Portal balance/statement/notification with strict isolation", async () => {
    // 1. Distributor registers a 1,500 SAR pending payment on ORD-2026-0061 via Screen 20 Portal
    const reg = await executePortalAction({
      action: "REGISTER_PAYMENT",
      role: "distributor",
      userId: "USR-DIST-001",
      orderCode: "ORD-2026-0061",
      amountMinor: 150000,
      method: "BANK_TRANSFER",
      reference: "SNB-BRIDGE-611500",
      paidAt: "2026-11-26T09:00:00Z",
      receiptFile: {
        fileName: "snb-611500.png",
        mimeType: "image/png",
        sizeBytes: 18400,
        previewDataUrl: null,
      },
      notesAr: "دفعة جزئية لتسوية رصيد ORD-2026-0061",
    });

    const portalPaymentId = String(reg.meta?.paymentId ?? "");
    expect(portalPaymentId).toBeTruthy();
    expect(reg.meta?.syncedToFinance).toBe(true);
    createdPortalPaymentIds.push(portalPaymentId);

    // Portal balance MUST remain unchanged (6,000 SAR unpaid) while payment is PENDING_CONFIRMATION!
    const ord61PortalPending = reg.workspace.orders.find(
      (o) => o.orderId === "ORD-2026-0061"
    )!;
    expect(ord61PortalPending.unpaidBalanceMinor).toBe(600000);
    expect(ord61PortalPending.pendingPaidMinor).toBe(750000); // 600,000 seeded + 150,000 new

    // Linked FinancePaymentRecord must exist in DB & Screen 15 workspace as PENDING_CONFIRMATION
    const dbPortalPay = await prisma.portalPaymentRecord.findUnique({
      where: { paymentId: portalPaymentId },
    });
    expect(dbPortalPay?.linkedFinancePaymentId).toBe(`FIN-${portalPaymentId}`);
    const financePaymentId = dbPortalPay!.linkedFinancePaymentId!;
    createdFinancePaymentIds.push(financePaymentId);

    const finWsPending = await getPaymentsWorkspace("finance_officer");
    const finPayPending = finWsPending.payments.find(
      (p) => p.paymentId === financePaymentId
    );
    expect(finPayPending).toBeDefined();
    expect(finPayPending?.verificationStatus).toBe("PENDING_CONFIRMATION");
    expect(finPayPending?.amountMinor).toBe(150000);
    expect(finPayPending?.payerPartyId).toBe("BP-DIST-MODERN");

    // Finance balance for ORD-2026-0061 MUST ALSO remain 600,000 while unconfirmed!
    const finModelPending = computePaymentsModel({
      ...finWsPending,
      nowMs: Date.parse(finWsPending.generatedAt),
    });
    expect(finModelPending.orderByCode.get("ORD-2026-0061")?.unpaidBalanceMinor).toBe(
      600000
    );

    // Live Notification emitted to Finance Officer (USR-FO-001) in Screen 19
    const finNotif = await prisma.commsUserNotification.findFirst({
      where: {
        orderCode: "ORD-2026-0061",
        recipientUserId: "USR-FO-001",
        eventType: "payment.pending_confirmation",
        source: "LIVE",
      },
      orderBy: { createdAt: "desc" },
    });
    expect(finNotif).toBeTruthy();
    expect(finNotif?.eventType).toBe("payment.pending_confirmation");

    // Server-side RBAC: External self-confirmation MUST STILL fail with 403!
    await expect(
      executePortalAction({
        action: "CONFIRM_PAYMENT_SELF",
        role: "distributor",
        userId: "USR-DIST-001",
        targetId: portalPaymentId,
      })
    ).rejects.toThrow();

    // 2. Finance Officer confirms the Portal-originated payment in Screen 15!
    await executePaymentsAction({
      action: "CONFIRM_PAYMENT",
      role: "finance_officer",
      paymentId: financePaymentId,
      verificationAcknowledged: true,
      confirmationReference: "FIN-BRG-CNF-611500",
    });

    // 3. Portal workspace for Distributor immediately reflects CONFIRMED status, reduced balance & notification!
    const distAfterConfirm = await getPortalWorkspace({
      role: "distributor",
      userId: "USR-DIST-001",
    });
    const confirmedPortalPay = distAfterConfirm.payments.find(
      (p) => p.paymentId === portalPaymentId
    );
    expect(confirmedPortalPay?.status).toBe("CONFIRMED");
    expect(confirmedPortalPay?.confirmationReference).toBe("FIN-BRG-CNF-611500");
    expect(confirmedPortalPay?.confirmedBy).toBe("الإدارة المالية — مصنع سنديان");

    const ord61AfterConfirm = distAfterConfirm.orders.find(
      (o) => o.orderId === "ORD-2026-0061"
    )!;
    expect(ord61AfterConfirm.unpaidBalanceMinor).toBe(450000); // 600,000 - 150,000!
    expect(ord61AfterConfirm.confirmedPaidMinor).toBe(1050000); // 900,000 + 150,000!

    const distNotif = distAfterConfirm.notifications.find(
      (n) => n.notificationId === `PNTF-FIN-CNF-${financePaymentId}`
    );
    expect(distNotif).toBeDefined();
    expect(distNotif?.eventType).toBe("payment.confirmed");

    // 4. STRICT ACCOUNT ISOLATION: Direct Customer & Customer-via-Distributor see ZERO distributor billing info!
    const rayyanWs = await getPortalWorkspace({
      role: "customer",
      userId: "USR-CUST-001",
    });
    expect(
      rayyanWs.payments.some((p) => p.paymentId === portalPaymentId)
    ).toBe(false);
    expect(
      rayyanWs.notifications.some(
        (n) => n.notificationId === `PNTF-FIN-CNF-${financePaymentId}`
      )
    ).toBe(false);

    const bainaWs = await getPortalWorkspace({
      role: "customer",
      userId: "USR-CUST-002",
    });
    expect(bainaWs.statement.isAvailableForAccount).toBe(false);
    expect(bainaWs.payments).toHaveLength(0);
    const bainaOrd61 = bainaWs.orders.find((o) => o.orderId === "ORD-2026-0061")!;
    expect(bainaOrd61.canViewFinancials).toBe(false);
    expect(bainaOrd61.unpaidBalanceMinor).toBeNull();
    expect(
      bainaWs.notifications.some(
        (n) => n.notificationId === `PNTF-FIN-CNF-${financePaymentId}`
      )
    ).toBe(false);
  });

  it("propagates Finance REJECT_PAYMENT back into Portal as REJECTED with reason and keeps unpaid balance unchanged", async () => {
    const reg2 = await executePortalAction({
      action: "REGISTER_PAYMENT",
      role: "distributor",
      userId: "USR-DIST-001",
      orderCode: "ORD-2026-0061",
      amountMinor: 100000,
      method: "BANK_TRANSFER",
      reference: "SNB-BRIDGE-REJ-611000",
      paidAt: "2026-11-26T10:00:00Z",
      receiptFile: {
        fileName: "snb-rej-611000.png",
        mimeType: "image/png",
        sizeBytes: 9600,
        previewDataUrl: null,
      },
    });
    const portalPayId2 = String(reg2.meta?.paymentId ?? "");
    createdPortalPaymentIds.push(portalPayId2);
    const finPayId2 = `FIN-${portalPayId2}`;
    createdFinancePaymentIds.push(finPayId2);

    await executePaymentsAction({
      action: "REJECT_PAYMENT",
      role: "finance_officer",
      paymentId: finPayId2,
      reasonCode: "INVALID_TRANSFER_REF",
      notesAr: "المرجع غير ظاهر بكشف الحساب البنكي",
    });

    const distAfterRej = await getPortalWorkspace({
      role: "distributor",
      userId: "USR-DIST-001",
    });
    const rejectedPay = distAfterRej.payments.find(
      (p) => p.paymentId === portalPayId2
    );
    expect(rejectedPay?.status).toBe("REJECTED");
    expect(rejectedPay?.rejectionReasonAr).toContain("مرجع التحويل البنكي غير صحيح");

    // Unpaid balance remains 450,000 (unchanged by rejection)
    const ord61 = distAfterRej.orders.find((o) => o.orderId === "ORD-2026-0061")!;
    expect(ord61.unpaidBalanceMinor).toBe(450000);

    const rejNotif = distAfterRej.notifications.find(
      (n) => n.notificationId === `PNTF-FIN-REJ-${finPayId2}`
    );
    expect(rejNotif).toBeDefined();
    expect(rejNotif?.requiresAction).toBe(true);
  });

  it("syncs sanitized order lifecycle milestones (04 -> 07 -> 12 -> 16) into Portal for scoped accounts without leaking internal data", async () => {
    const nowIso = new Date().toISOString();
    const submitted: SubmittedOrderContract = {
      schemaVersion: "1.0.0",
      orderId: syntheticOrderCode,
      draftId: "DFT-9951",
      submittedAt: nowIso,
      submittedAtRiyadhAr: nowIso,
      status: "submitted",
      isReferenceDemo: false,
      customer: {
        id: "CUST-RAYYAN",
        name: "مؤسسة الريان للمقاولات",
        mobile: "+966554821930",
        city: "الرياض",
        address: "حي الملقا — الرياض",
      },
      distributorName: null,
      salesRepName: "خالد العتيبي",
      notes: "ملحق فيلا الريان الشمالية",
      lines: [
        {
          lineId: "LN-01",
          quantity: 1,
          locationNote: "مدخل الملحق",
          notes: "",
          configuration: {
            model: "FLAT",
            color: "light_oak",
            openingWidthMm: 900,
            openingHeightMm: 2100,
            wallThicknessMm: 150,
            hingeSide: "right",
            swingDirection: "push",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            lockType: "standard",
          },
          pricingSnapshot: {
            unitTotalHalala: 207000,
            lineTotalHalala: 207000,
          },
        },
      ],
      pricingSummary: {
        currency: "SAR",
        vatRate: 0.15,
        subtotalHalala: 180000,
        vatHalala: 27000,
        grandTotalHalala: 207000,
        recordedDepositHalala: 0,
        arithmeticRemainingHalala: 207000,
        confirmedPaidHalala: 0,
        confirmedUnpaidBalanceHalala: 207000,
        isEstimated: true,
      },
      advancePayment: {
        method: "none",
        amountHalala: 0,
        referenceCode: null,
        repName: null,
        handoverDate: null,
        receiptMetadata: null,
        notes: null,
        verificationStatus: "NO_DEPOSIT",
        verificationStatusLabelAr: "لا توجد دفعة مسجلة",
      },
      attachmentsMetadata: [],
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        declaredAt: nowIso,
      },
      acknowledgedWarnings: [],
      activityLog: [],
    };

    // 1. Screen 04 submit -> Portal SUBMITTED (visible ONLY to BP-CUST-RAYYAN!)
    await syncSubmittedOrderToPortal(submitted);

    const rayyanSub = await getPortalWorkspace({
      role: "customer",
      userId: "USR-CUST-001",
    });
    expect(
      rayyanSub.orders.find((o) => o.orderId === syntheticOrderCode)?.orderStatus
    ).toBe("SUBMITTED");

    const distSub = await getPortalWorkspace({
      role: "distributor",
      userId: "USR-DIST-001",
    });
    expect(distSub.orders.some((o) => o.orderId === syntheticOrderCode)).toBe(
      false
    );

    // 2. Screen 07 CORRECTION_REQUIRED -> Portal CORRECTION_REQUIRED + scoped alert
    const mockApprovalOrder = {
      orderCode: syntheticOrderCode,
      status: "CORRECTION_REQUIRED",
      paymentSummary: {
        subtotalHalala: 180000,
        vatHalala: 27000,
        totalHalala: 207000,
        requiredDepositHalala: 62100,
        payments: [],
      },
      generatedDoors: [
        {
          doorId: "DR-009951",
          orderCode: syntheticOrderCode,
          lineId: "LN-01",
          modelCode: "FLAT",
          colorCode: "light_oak",
          colorNameAr: "بلوط فاتح",
          widthMm: 900,
          heightMm: 2100,
          wallThicknessMm: 150,
          approvedConfiguration: submitted.lines[0]!.configuration,
        },
      ],
    } as unknown as ApprovalOrderDto;

    await syncApprovalDecisionToPortal({
      order: mockApprovalOrder,
      status: "CORRECTION_REQUIRED",
      correctionReasonAr: "يرجى تأكيد اتجاه فتح باب الملحق.",
      correctionAffectedLines: ["LN-01"],
      correctionIssueTypeAr: "تأكيد اتجاه الفتح",
    });

    const rayyanCorr = await getPortalWorkspace({
      role: "customer",
      userId: "USR-CUST-001",
    });
    const ordCorr = rayyanCorr.orders.find(
      (o) => o.orderId === syntheticOrderCode
    )!;
    expect(ordCorr.orderStatus).toBe("CORRECTION_REQUIRED");
    expect(ordCorr.correctionDetails?.reviewerNoteAr).toContain("اتجاه فتح");

    // 3. Screen 07 APPROVED -> Portal APPROVED with generated DR-009951
    await syncApprovalDecisionToPortal({
      order: { ...mockApprovalOrder, status: "APPROVED" },
      status: "APPROVED",
    });

    // 4. Screen 12 QC PASS -> Portal READY (1/1 = 100%)
    await syncQualityPassToPortal({
      orderCode: syntheticOrderCode,
      doorCode: "DR-009951",
    });

    const rayyanReady = await getPortalWorkspace({
      role: "customer",
      userId: "USR-CUST-001",
    });
    const ordReady = rayyanReady.orders.find(
      (o) => o.orderId === syntheticOrderCode
    )!;
    expect(ordReady.progress.readyDoors).toBe(1);
    expect(ordReady.progress.isFullyReady).toBe(true);

    // 5. Screen 16 DISPATCHED & DELIVERED -> Portal DELIVERED + confirmedDeliveryAt + zero leakage
    await syncDeliveryMilestoneToPortal({
      orderCode: syntheticOrderCode,
      phase: "DISPATCHED",
      etaAt: new Date(Date.now() + 4 * 3_600_000),
    });
    await syncDeliveryMilestoneToPortal({
      orderCode: syntheticOrderCode,
      phase: "DELIVERED",
      deliveredAt: new Date(),
    });

    const rayyanDel = await getPortalWorkspace({
      role: "customer",
      userId: "USR-CUST-001",
    });
    const ordDel = rayyanDel.orders.find(
      (o) => o.orderId === syntheticOrderCode
    )!;
    expect(ordDel.orderStatus).toBe("DELIVERED");
    expect(ordDel.confirmedDeliveryAt).toBeTruthy();
    expect(ordDel.progress.deliveredDoors).toBe(1);

    const serialized = JSON.stringify(rayyanDel);
    expect(serialized).not.toContain("reorderPoint");
    expect(serialized).not.toContain("linkedFinancePaymentId");
  });
});
