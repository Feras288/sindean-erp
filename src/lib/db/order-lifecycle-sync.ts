import { MesStage, type Prisma } from "@prisma/client";
import type {
  ApprovalLineItem,
  ApprovalOrderDto,
  ApprovalOrderStatus,
  ApprovalPaymentEntry,
  ApprovalPaymentSummary,
  ApprovedDoorUnit,
} from "@/domain/approval/types";
import {
  CPQ_ARCHITRAVE_OPTIONS,
  CPQ_COLORS,
  CPQ_FRAME_OPTIONS,
  CPQ_LOCK_OPTIONS,
  CPQ_VAT_RATE,
} from "@/domain/cpq/config";
import type {
  Order360Customer,
  Order360Dto,
  Order360LifecycleStage,
  Order360LineItem,
  Order360Payment,
} from "@/domain/order-detail/types";
import { formatRiyadhTimestamp } from "@/domain/order-review/engine";
import {
  ORDER_REVIEW_SCHEMA_VERSION,
  type ReviewPaymentMethod,
  type ReviewPaymentStatus,
  type SubmittedOrderContract,
} from "@/domain/order-review/types";
import type {
  RevisionDoorUnit,
  RevisionMaterialStock,
  RevisionSpecSnapshot,
} from "@/domain/revisions/types";
import type { CatalogOrderDoorSpec, WorkOrderDto } from "@/domain/work-orders/types";
import { prisma } from "./prisma";
import {
  syncApprovalTransitionToWorkflow,
  syncSubmittedOrderToWorkflow,
} from "./workflow-lifecycle-bridge";
import { syncSubmittedOrderToPortal } from "./portal-finance-orders-bridge";

const PROTECTED_CANONICAL_CODES = new Set(["ORD-2026-0042"]);
const PROTECTED_WO_CATALOG_CODES = new Set([
  "ORD-2026-0042",
  "ORD-2026-0051",
  "ORD-2026-0052",
  "ORD-2026-0056",
  "ORD-2026-0057",
  "ORD-2026-0058",
  "ORD-2026-0059",
  "ORD-2026-0039",
  "ORD-2026-0061",
]);

const DEFAULT_REV_STOCKS: RevisionMaterialStock[] = [
  {
    materialCode: "MAT-PVC-FILM",
    nameAr: "فيلم قشرة PVC للتلبيس",
    unitAr: "م²",
    isPieceUnit: false,
    wasteRate: 0.06,
    availableStock: 45,
  },
  {
    materialCode: "MAT-ARCH-WPC",
    nameAr: "براويز WPC قياسية",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0.08,
    availableStock: 28,
  },
  {
    materialCode: "MAT-GLASS-S",
    nameAr: "شريحة زجاج أمان مصنفر (GLASS-S)",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0,
    availableStock: 4,
  },
  {
    materialCode: "MAT-LOCK-HEAVY",
    nameAr: "أقفال خدمة شاقة خاصة",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0,
    availableStock: 10,
  },
  {
    materialCode: "MAT-HINGE-HD",
    nameAr: "مفصلات فولاذية ثقيلة",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0,
    availableStock: 100,
  },
  {
    materialCode: "MAT-RUBBER-SEAL",
    nameAr: "ربر عزل صوتي ورطوبة",
    unitAr: "متر",
    isPieceUnit: false,
    wasteRate: 0.05,
    availableStock: 150,
  },
];

function mapPaymentMethodTo360(
  raw: SubmittedOrderContract["advancePayment"]["method"]
): "bank_transfer" | "cash_with_rep" | "pos_mada" {
  if (raw === "cash_with_rep") return "cash_with_rep";
  if (raw === "pos_mada") return "pos_mada";
  return "bank_transfer";
}

function mapPaymentMethodLabelAr(
  raw: SubmittedOrderContract["advancePayment"]["method"]
): string {
  if (raw === "cash_with_rep") return "نقد مع المندوب (بانتظار التحقق)";
  if (raw === "pos_mada") return "بطاقة مدى / POS (بانتظار التحقق)";
  if (raw === "bank_transfer") return "تحويل بنكي (بانتظار التحقق)";
  return "لا توجد دفعة مسجلة عند الإرسال";
}

/**
 * BRIDGE 1 (Screen 04 -> Screen 07 + Screen 06):
 * Immediately propagates a newly submitted order (`ORD-2026-XXXX`) from `/order-review`
 * into `ApprovalOrderRecord` (so it enters the Coordinator review queue in `/approval`)
 * AND into `OrderDetailRecord` (so clicking it in `/orders` opens `/orders/ORD-2026-XXXX` cleanly).
 */
export async function syncSubmittedOrderToLifecycle(
  submitted: SubmittedOrderContract
): Promise<void> {
  // Never overwrite canonical seeded ORD-2026-0042 when replaying the Screen 04 Reference Demo
  if (submitted.isReferenceDemo || PROTECTED_CANONICAL_CODES.has(submitted.orderId)) {
    return;
  }

  const now = new Date(submitted.submittedAt);
  const nowIso = now.toISOString();
  const plannedDelivery = new Date(now.getTime() + 14 * 86_400_000);

  const approvalLines: ApprovalLineItem[] = submitted.lines.map((line) => ({
    lineId: line.lineId,
    quantity: line.quantity,
    locationNote: line.locationNote || "موقع المشروع",
    notes: line.notes || "",
    unitTotalHalala: line.pricingSnapshot.unitTotalHalala,
    lineTotalHalala: line.pricingSnapshot.lineTotalHalala,
    configuration: line.configuration,
  }));

  const requiredDepositHalala = Math.round(submitted.pricingSummary.grandTotalHalala * 0.3);
  const recordedDepositHalala = submitted.advancePayment.amountHalala;
  const methodCode = mapPaymentMethodTo360(submitted.advancePayment.method);
  const methodLabelAr = mapPaymentMethodLabelAr(submitted.advancePayment.method);

  const approvalPayments: ApprovalPaymentEntry[] =
    recordedDepositHalala > 0
      ? [
          {
            paymentRef:
              submitted.advancePayment.referenceCode || `PAY-${submitted.orderId}-01`,
            amountHalala: recordedDepositHalala,
            method: methodCode,
            methodLabelAr,
            status: "PENDING_VERIFICATION",
            recordedAt: nowIso,
            recordedBy: submitted.salesRepName ?? "الشاشة 04",
            repName: submitted.advancePayment.repName ?? submitted.salesRepName,
            receiptFileName: submitted.advancePayment.receiptMetadata?.fileName ?? null,
            notesAr:
              submitted.advancePayment.notes ||
              "دفعة مقدمة مسجلة من شاشة المراجعة والإرسال (04) — بانتظار التحقق المالي.",
          },
        ]
      : [];

  const approvalPaymentSummary: ApprovalPaymentSummary = {
    subtotalHalala: submitted.pricingSummary.subtotalHalala,
    vatHalala: submitted.pricingSummary.vatHalala,
    totalHalala: submitted.pricingSummary.grandTotalHalala,
    requiredDepositHalala,
    payments: approvalPayments,
  };

  const attachments = submitted.attachmentsMetadata.map((att, idx) => ({
    id: `ATT-${submitted.orderId}-${idx + 1}`,
    fileName: att.fileName,
    kindAr:
      att.kind === "field_photo"
        ? "صورة موقع"
        : att.kind === "blueprint"
          ? "مخطط مقاسات"
          : att.kind === "receipt"
            ? "إيصال دفعة"
            : "مرفق فني",
    sizeBytes: att.sizeBytes,
    addedAt: att.addedAt || nowIso,
    addedBy: submitted.salesRepName ?? submitted.distributorName ?? "الشاشة 04",
    lineId: att.lineId ?? null,
  }));

  const approvalCustomer = {
    name: submitted.customer.name,
    mobile: submitted.customer.mobile,
    city: submitted.customer.city,
    address: submitted.customer.address,
    projectName:
      submitted.notes?.trim() ||
      submitted.lines[0]?.locationNote ||
      `مشروع ${submitted.customer.name}`,
  };

  const initialApprovalAudit = [
    {
      eventId: `AUD-SUB-${submitted.orderId}`,
      orderCode: submitted.orderId,
      action: "ORDER_SUBMITTED",
      titleAr: `استلام طلب جديد ${submitted.orderId} من شاشة المراجعة والإرسال (04)`,
      descriptionAr: `تم إدراج الطلب (${submitted.lines.length} بنود / ${submitted.lines.reduce((s, l) => s + l.quantity, 0)} باباً) في قائمة المراجعة الفنية للمنسق.`,
      actorName: submitted.salesRepName ?? submitted.distributorName ?? "مندوب المبيعات",
      actorRoleAr: "مرسل عبر الشاشة 04",
      occurredAt: nowIso,
      beforeStatus: "DRAFT",
      afterStatus: "SUBMITTED",
      reasonOrNoteAr: null,
    },
  ];

  // 1. Upsert into ApprovalOrderRecord (Screen 07)
  await prisma.approvalOrderRecord.upsert({
    where: { orderCode: submitted.orderId },
    update: {
      status: "SUBMITTED",
      customerJson: approvalCustomer as unknown as Prisma.InputJsonValue,
      distributorName: submitted.distributorName,
      salesRepName: submitted.salesRepName,
      linesJson: approvalLines as unknown as Prisma.InputJsonValue,
      paymentSummaryJson: approvalPaymentSummary as unknown as Prisma.InputJsonValue,
      attachmentsJson: attachments as unknown as Prisma.InputJsonValue,
    },
    create: {
      orderCode: submitted.orderId,
      status: "SUBMITTED",
      priority: "normal",
      scenarioTag: "live_submitted_from_04",
      customerJson: approvalCustomer as unknown as Prisma.InputJsonValue,
      distributorName: submitted.distributorName,
      salesRepName: submitted.salesRepName,
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: now,
      submittedAt: now,
      enteredQueueAt: now,
      plannedDeliveryAt: plannedDelivery,
      linesJson: approvalLines as unknown as Prisma.InputJsonValue,
      paymentSummaryJson: approvalPaymentSummary as unknown as Prisma.InputJsonValue,
      attachmentsJson: attachments as unknown as Prisma.InputJsonValue,
      auditEventsJson: initialApprovalAudit as unknown as Prisma.InputJsonValue,
    },
  });

  // 2. Upsert into OrderDetailRecord (Screen 06) so clicking from /orders works immediately!
  const lines360: Order360LineItem[] = approvalLines.map((l) => ({
    lineId: l.lineId,
    quantity: l.quantity,
    locationNote: l.locationNote,
    notes: l.notes,
    unitTotalHalala: l.unitTotalHalala,
    lineTotalHalala: l.lineTotalHalala,
    configuration: l.configuration,
  }));

  const payments360: Order360Payment[] = approvalPayments.map((p) => ({
    paymentRef: p.paymentRef,
    amountHalala: p.amountHalala,
    method: p.method,
    methodLabelAr: p.methodLabelAr,
    recordedAt: p.recordedAt,
    recordedBy: p.recordedBy,
    repName: p.repName,
    status: "PENDING_VERIFICATION",
    confirmedAt: null,
    confirmedBy: null,
    receiptFileName: p.receiptFileName,
    notesAr: p.notesAr ?? "",
  }));

  const lifecycleStages: Order360LifecycleStage[] = [
    {
      stageCode: "DRAFT",
      labelAr: "مسودة",
      state: "completed",
      occurredAt: nowIso,
      actorName: submitted.salesRepName ?? "المستخدم",
      actorRole: "معالج التكوين (03)",
      notesAr: `إنشاء الطلب من معالج تكوين الأبواب (${approvalLines.length} بنود).`,
    },
    {
      stageCode: "SUBMITTED",
      labelAr: "مرسل",
      state: "current",
      occurredAt: nowIso,
      actorName: submitted.salesRepName ?? "المستخدم",
      actorRole: "المراجعة والإرسال (04)",
      notesAr: "تم إرسال الطلب إلى قائمة المراجعة والاعتماد في الشاشة 07.",
    },
    {
      stageCode: "IN_REVIEW",
      labelAr: "قيد المراجعة",
      state: "upcoming",
      occurredAt: null,
      actorName: null,
      actorRole: null,
      notesAr: null,
    },
    {
      stageCode: "AWAITING_APPROVAL",
      labelAr: "بانتظار الاعتماد",
      state: "upcoming",
      occurredAt: null,
      actorName: null,
      actorRole: null,
      notesAr: null,
    },
    {
      stageCode: "APPROVED",
      labelAr: "معتمد",
      state: "upcoming",
      occurredAt: null,
      actorName: null,
      actorRole: null,
      notesAr: null,
    },
    {
      stageCode: "IN_PRODUCTION",
      labelAr: "قيد الإنتاج",
      state: "upcoming",
      occurredAt: null,
      actorName: null,
      actorRole: null,
      notesAr: null,
    },
    {
      stageCode: "READY",
      labelAr: "جاهز للتسليم",
      state: "upcoming",
      occurredAt: null,
      actorName: null,
      actorRole: null,
      notesAr: null,
    },
    {
      stageCode: "DELIVERED",
      labelAr: "مُسلَّم",
      state: "upcoming",
      occurredAt: null,
      actorName: null,
      actorRole: null,
      notesAr: null,
    },
  ];

  const customer360: Order360Customer = {
    name: submitted.customer.name,
    mobile: submitted.customer.mobile,
    city: submitted.customer.city,
    address: submitted.customer.address,
    projectName:
      submitted.notes?.trim() ||
      submitted.lines[0]?.locationNote ||
      `مشروع ${submitted.customer.name}`,
  };

  const approvedSpec360: Order360Dto["approvedSpec"] = {
    activeVersion: {
      versionId: "UNAPPROVED-DRAFT",
      revisionCode: "R00",
      status: "ACTIVE",
      approvedAt: nowIso,
      approvedBy: "بانتظار الاعتماد النهائي في الشاشة 07",
      effectiveNoteAr:
        "الطلب مرسل وبانتظار المراجعة والاعتماد في الشاشة 07 قبل توليد معرفات الأبواب.",
      lines: lines360,
    },
    previousVersions: [],
  };

  await prisma.orderDetailRecord.upsert({
    where: { orderCode: submitted.orderId },
    update: {
      status: "SUBMITTED",
      customerJson: customer360 as unknown as Prisma.InputJsonValue,
      linesJson: lines360 as unknown as Prisma.InputJsonValue,
      approvedSpecJson: approvedSpec360 as unknown as Prisma.InputJsonValue,
      paymentsJson: payments360 as unknown as Prisma.InputJsonValue,
    },
    create: {
      orderCode: submitted.orderId,
      status: "SUBMITTED",
      customerJson: customer360 as unknown as Prisma.InputJsonValue,
      distributorName: submitted.distributorName,
      salesRepId: submitted.salesRepName === "خالد العتيبي" ? "rep-khaled" : null,
      salesRepName: submitted.salesRepName,
      orderCreatedAt: now,
      submittedAt: now,
      approvedAt: null,
      plannedDeliveryAt: plannedDelivery,
      deliveredAt: null,
      lifecycleEventsJson: lifecycleStages as unknown as Prisma.InputJsonValue,
      linesJson: lines360 as unknown as Prisma.InputJsonValue,
      doorUnitsJson: [] as unknown as Prisma.InputJsonValue,
      approvedSpecJson: approvedSpec360 as unknown as Prisma.InputJsonValue,
      revisionsJson: [] as unknown as Prisma.InputJsonValue,
      paymentsJson: payments360 as unknown as Prisma.InputJsonValue,
      attachmentsJson: attachments.map((a) => ({
        ...a,
        mimeType: a.fileName.endsWith(".pdf") ? "application/pdf" : "image/jpeg",
        protectedApproved: false,
        hasLocalFile: false,
        noteAr: "مرفق مرسل مع الطلب من الشاشة 04.",
      })) as unknown as Prisma.InputJsonValue,
      documentsJson: [
        {
          id: `DOC-STMT-${submitted.orderId}`,
          docType: "account_statement",
          titleAr: "كشف الحساب الأولي للطلب",
          referenceCode: `STMT-${submitted.orderId}`,
          createdAt: nowIso,
          statusAr: "بانتظار الاعتماد والتحقق المالي",
          summaryAr: "ملخص القيمة التقديرية والدفعة المقدمة المسجلة.",
          linkedRoute: null,
        },
      ] as unknown as Prisma.InputJsonValue,
      notificationsJson: [] as unknown as Prisma.InputJsonValue,
      internalCommentsJson: [] as unknown as Prisma.InputJsonValue,
      auditEventsJson: [
        {
          eventId: `AUD-360-${submitted.orderId}`,
          category: "status",
          titleAr: `إرسال الطلب ${submitted.orderId} من الشاشة 04`,
          descriptionAr:
            "الطلب جاهز الآن لبدء المراجعة الفنية في شاشة المراجعة والاعتماد (07).",
          actorName: submitted.salesRepName ?? "مندوب المبيعات",
          actorRoleAr: "الشاشة 04",
          occurredAt: nowIso,
          entityRef: submitted.orderId,
          beforeValueAr: "DRAFT",
          afterValueAr: "SUBMITTED",
        },
      ] as unknown as Prisma.InputJsonValue,
      stockAlertsJson: [] as unknown as Prisma.InputJsonValue,
    },
  });

  // 3. Materialize live order immediately in Screen 25 (/workflow) & scoped Portal (Screen 20)
  await syncSubmittedOrderToWorkflow(submitted);
  await syncSubmittedOrderToPortal(submitted);
}

/**
 * BRIDGE 2A (Screen 07 status transitions -> Screen 05 OrderSubmission + Screen 06 OrderDetailRecord):
 * Keeps `/orders` and `/orders/[orderCode]` live-synced during IN_REVIEW / CORRECTION_REQUIRED / AWAITING_APPROVAL / REJECTED / APPROVED.
 */
export async function syncApprovalStatusToOrders(
  orderCode: string,
  nextStatus: ApprovalOrderStatus
): Promise<void> {
  if (PROTECTED_CANONICAL_CODES.has(orderCode)) return;

  await prisma.orderSubmission.updateMany({
    where: { orderCode },
    data: { status: nextStatus },
  });

  if (nextStatus !== "APPROVED") {
    await prisma.orderDetailRecord.updateMany({
      where: { orderCode },
      data: { status: nextStatus },
    });
  }
}

/**
 * BRIDGE 2B (Screen 07 Final Approval -> Screen 24 WorkOrderCatalogOrder + Screen 08 RevisionOrderContext + Screen 05):
 * Immediately makes any approved order eligible to create a Manufacturing Work Order in `/work-orders`
 * AND available for Engineering Revisions in `/revisions`!
 */
export async function syncApprovedOrderToDownstreamFactory(
  ord: ApprovalOrderDto
): Promise<void> {
  if (PROTECTED_CANONICAL_CODES.has(ord.orderCode)) return;

  const now = new Date();
  const nowIso = now.toISOString();
  const generatedDoors = ord.generatedDoors ?? [];
  const lineById = new Map(ord.lines.map((l) => [l.lineId, l]));
  const approverName = ord.approvalRecord?.approverName ?? "م. عبدالكريم السديري";

  // 1. Update OrderSubmission status -> APPROVED (so Screen 05 /orders updates live!)
  await prisma.orderSubmission.updateMany({
    where: { orderCode: ord.orderCode },
    data: { status: "APPROVED" },
  });

  // 2. Sync to WorkOrderCatalogOrder (Screen 24 /work-orders Creation Wizard!)
  if (!PROTECTED_WO_CATALOG_CODES.has(ord.orderCode) && generatedDoors.length > 0) {
    const woDoors: CatalogOrderDoorSpec[] = generatedDoors.map((gd) => {
      const line = lineById.get(gd.lineId) ?? ord.lines[0]!;
      const cfg = line.configuration;
      const colorMeta = CPQ_COLORS[cfg.color];
      const swingAr = `${cfg.hingeSide === "right" ? "يمين" : "يسار"} ${
        cfg.swingDirection === "push" ? "دفع" : "سحب"
      }`;
      const lockAr = CPQ_LOCK_OPTIONS[cfg.lockType].nameAr;
      const frameAr = `${CPQ_FRAME_OPTIONS[cfg.frameOption].nameAr} · ${CPQ_ARCHITRAVE_OPTIONS[cfg.architraveOption].nameAr}`;

      return {
        doorCode: gd.doorId,
        modelCode: cfg.model,
        colorNameAr: colorMeta.nameAr,
        colorCode: cfg.color,
        widthMm: cfg.openingWidthMm,
        heightMm: cfg.openingHeightMm,
        wallThicknessMm: cfg.wallThicknessMm,
        swingAr,
        lockAr,
        frameAr,
        approvedSpecRevision: "R01",
        bomSnapshotId: `BOM-SNAP-${gd.doorId}-R01`,
        routingSnapshotId: "RT-WPC-5ST-QC",
        pendingRevisionImpact: null,
      };
    });

    const confirmedPaidHalala = ord.paymentSummary.payments
      .filter((p) => p.status === "CONFIRMED")
      .reduce((sum, p) => sum + p.amountHalala, 0);
    const unpaidBalanceHalala = Math.max(
      0,
      ord.paymentSummary.totalHalala - confirmedPaidHalala
    );

    await prisma.workOrderCatalogOrder.upsert({
      where: { orderCode: ord.orderCode },
      update: {
        approvalStatus: "APPROVED",
        approvedAt: now,
        approvedBy: approverName,
        unpaidBalanceHalala,
        doorsJson: woDoors as unknown as Prisma.InputJsonValue,
      },
      create: {
        orderCode: ord.orderCode,
        customerName: ord.customer.name,
        projectName:
          ord.customer.projectName ||
          ord.lines[0]?.locationNote ||
          `مشروع ${ord.customer.name} — ${ord.customer.city}`,
        distributorName: ord.distributorName,
        salesRepName: ord.salesRepName ?? "مندوب المبيعات",
        city: ord.customer.city,
        approvalStatus: "APPROVED",
        approvedAt: now,
        approvedBy: approverName,
        unpaidBalanceHalala,
        deliveryHoldReason: null,
        pendingRevisionCode: null,
        revisionSummaryAr: null,
        doorsJson: woDoors as unknown as Prisma.InputJsonValue,
      },
    });
  }

  // 3. Sync to RevisionOrderContext (Screen 08 /revisions)
  if (generatedDoors.length > 0) {
    const revDoors: RevisionDoorUnit[] = generatedDoors.map((gd) => {
      const line = lineById.get(gd.lineId) ?? ord.lines[0]!;
      return {
        doorId: gd.doorId,
        lineId: gd.lineId,
        currentSpecVersion: "SPEC-V1",
        configuration: { ...line.configuration },
        unitPriceHalala: line.unitTotalHalala,
        status: "WAITING_PRODUCTION",
        originalStatusBeforeRevisionHold: null,
        currentStation: "CLADDING",
        completedStations: [],
        lastActivityAt: nowIso,
        lastActivityAr: "معتمد في الشاشة 07 — جاهز لإنشاء أمر التشغيل",
        qualityState: "PENDING",
        preExistingHoldReasonAr: null,
        revisionHoldId: null,
        revisionHoldReasonAr: null,
        revisionHoldStartedAt: null,
        consumedMaterials: {},
        historyEvents: [
          {
            at: nowIso,
            titleAr: `توليد معرف الباب ${gd.doorId} واعتماد SPEC-V1`,
            actorAr: approverName,
            noteAr: null,
          },
        ],
      };
    });

    const configurationsByDoor: Record<string, RevisionDoorUnit["configuration"]> = {};
    for (const d of revDoors) {
      configurationsByDoor[d.doorId] = d.configuration;
    }

    const snapshots: RevisionSpecSnapshot[] = [
      {
        versionId: "SPEC-V1",
        orderCode: ord.orderCode,
        sourceRevisionCode: "R00",
        approvedAt: nowIso,
        approvedBy: approverName,
        effectiveDoorIds: revDoors.map((d) => d.doorId),
        configurationsByDoor,
        totalHalala: ord.paymentSummary.totalHalala,
        noteAr: `النسخة المعتمدة الأساسية SPEC-V1 (${revDoors.length} باباً).`,
      },
    ];

    await prisma.revisionOrderContext.upsert({
      where: { orderCode: ord.orderCode },
      update: {
        orderStatus: "APPROVED",
        approvedTotalHalala: ord.paymentSummary.totalHalala,
        doorsJson: revDoors as unknown as Prisma.InputJsonValue,
        snapshotsJson: snapshots as unknown as Prisma.InputJsonValue,
      },
      create: {
        orderCode: ord.orderCode,
        orderStatus: "APPROVED",
        customerJson: ord.customer as unknown as Prisma.InputJsonValue,
        distributorName: ord.distributorName,
        salesRepName: ord.salesRepName,
        plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
        approvedTotalHalala: ord.paymentSummary.totalHalala,
        activeSpecVersion: "SPEC-V1",
        snapshotsJson: snapshots as unknown as Prisma.InputJsonValue,
        doorsJson: revDoors as unknown as Prisma.InputJsonValue,
        materialStocksJson: DEFAULT_REV_STOCKS as unknown as Prisma.InputJsonValue,
      },
    });
  }
}

/**
 * BRIDGE 3 (Screen 24 Work Order Release & Closure -> Screen 05 / 06 / 08 + MES `/admin/mes` & `/track`):
 * When a Work Order is released to shop floor (`RELEASE_WORK_ORDER`) or closed (`CLOSE_WORK_ORDER`),
 * updates upstream order statuses AND creates/updates a real `ManufacturingOrder` + `MesBatch`
 * so the user can track live production immediately on `/admin/mes` and `/track?code=ORD-2026-XXXX`!
 */
export async function syncWorkOrderLifecycleToProductionAndMes(params: {
  workOrder: WorkOrderDto;
  phase: "RELEASED" | "CLOSED";
  actorName: string;
}): Promise<void> {
  const { workOrder, phase, actorName } = params;
  const orderCode = workOrder.commercialOrderCode;
  const now = new Date();
  const nowIso = now.toISOString();

  // 1. Update upstream commercial & detail statuses (skip canonical ORD-2026-0042 seeded fixture)
  if (!PROTECTED_CANONICAL_CODES.has(orderCode)) {
    const nextOrderStatus = phase === "CLOSED" ? "READY" : "IN_PRODUCTION";

    await prisma.orderSubmission.updateMany({
      where: { orderCode },
      data: { status: nextOrderStatus },
    });

    await prisma.revisionOrderContext.updateMany({
      where: { orderCode },
      data: { orderStatus: nextOrderStatus },
    });

    const existingDetail = await prisma.orderDetailRecord.findUnique({
      where: { orderCode },
    });
    if (existingDetail) {
      const stages = Array.isArray(existingDetail.lifecycleEventsJson)
        ? (existingDetail.lifecycleEventsJson as unknown as Order360LifecycleStage[])
        : [];
      const updatedStages = stages.map((st) => {
        if (phase === "RELEASED") {
          if (st.stageCode === "APPROVED") {
            return { ...st, state: "completed" as const };
          }
          if (st.stageCode === "IN_PRODUCTION") {
            return {
              ...st,
              state: "current" as const,
              occurredAt: st.occurredAt ?? nowIso,
              actorName,
              actorRole: "إدارة أوامر التشغيل (24)",
              notesAr: `إطلاق أمر التشغيل ${workOrder.workOrderNumber} إلى صالة الإنتاج (${workOrder.units.length} باباً).`,
            };
          }
        } else if (phase === "CLOSED") {
          if (st.stageCode === "IN_PRODUCTION") {
            return { ...st, state: "completed" as const };
          }
          if (st.stageCode === "READY") {
            return {
              ...st,
              state: "current" as const,
              occurredAt: nowIso,
              actorName,
              actorRole: "إدارة أوامر التشغيل (24)",
              notesAr: `اكتمل تصنيع وإغلاق أمر التشغيل ${workOrder.workOrderNumber} — جميع الأبواب جاهزة.`,
            };
          }
        }
        return st;
      });

      await prisma.orderDetailRecord.update({
        where: { orderCode },
        data: {
          status: nextOrderStatus,
          lifecycleEventsJson: updatedStages as unknown as Prisma.InputJsonValue,
        },
      });
    }
  }

  // 2. Sync to live MES (`ManufacturingOrder` + `MesBatch`) so `/admin/mes` & `/track` work immediately!
  const doorSeries = await prisma.doorSeries.findFirst({
    where: { isActive: true },
    orderBy: { featuredRank: "asc" },
  });
  if (!doorSeries) return;

  const existingMesOrder = await prisma.manufacturingOrder.findUnique({
    where: { orderNumber: orderCode },
    include: { batches: true },
  });

  const targetStage = phase === "CLOSED" ? MesStage.PACKAGING : MesStage.EXTRUSION;
  const firstUnit = workOrder.units[0];

  if (!existingMesOrder) {
    const normalizedWoNum = workOrder.workOrderNumber.replace(/^WO-/i, "");
    const qrSerial = `SINDEAN-WO-${normalizedWoNum}`;
    await prisma.manufacturingOrder.create({
      data: {
        orderNumber: orderCode,
        customerName: workOrder.customerName,
        companyName: workOrder.customerName,
        customerTrack: "contractor",
        city: "الرياض",
        projectName: workOrder.projectName,
        doorSeriesId: doorSeries.id,
        finishCode: firstUnit?.colorCode ?? doorSeries.defaultFinishId,
        coreSpec: "wpc-45mm-solid",
        dimensionSpec: firstUnit
          ? `${firstUnit.widthMm}x${firstUnit.heightMm}mm`
          : "900x2100mm",
        frameSpec: firstUnit?.frameAr ?? "مع حلق WPC وبراويز جهتين",
        totalDoors: workOrder.units.length,
        appliedTierId: workOrder.units.length >= 20 ? "project-b2b" : "standard",
        grandTotalHalala: workOrder.units.length * 185000,
        priority: workOrder.priority === "urgent" ? "priority_b2b" : "standard",
        targetDeliveryDate: new Date(workOrder.plannedCompletionAt),
        currentStage: targetStage,
        batches: {
          create: {
            batchCode: workOrder.workOrderNumber,
            qrSerial,
            productionLine: "LINE-WPC-01 • Riyadh Shop Floor",
            roomTag: `${workOrder.workOrderNumber} (${workOrder.units.length} باباً)`,
            doorCount: workOrder.units.length,
            currentStage: targetStage,
            qcLaserPassed: phase === "CLOSED",
            events: {
              create: {
                stage: targetStage,
                station:
                  phase === "CLOSED"
                    ? "بوابة التغليف والفحص النهائي"
                    : "محطة التلبيس — إطلاق أمر التشغيل",
                operatorName: actorName,
                notesAr:
                  phase === "CLOSED"
                    ? `اكتمل تصنيع وإغلاق أمر التشغيل ${workOrder.workOrderNumber} واجتياز الجودة.`
                    : `تم إطلاق أمر التشغيل ${workOrder.workOrderNumber} من الشاشة 24 وبدء التتبع الحي في صالة الإنتاج.`,
                notesEn:
                  phase === "CLOSED"
                    ? `Work order ${workOrder.workOrderNumber} completed and passed QC.`
                    : `Work order ${workOrder.workOrderNumber} released to Riyadh WPC shop floor.`,
                qcMetric: `${workOrder.units.length} doors • ${workOrder.workOrderNumber}`,
              },
            },
          },
        },
      },
    });
  } else {
    await prisma.manufacturingOrder.update({
      where: { id: existingMesOrder.id },
      data: { currentStage: targetStage },
    });

    const batch = existingMesOrder.batches[0];
    if (batch) {
      await prisma.mesBatch.update({
        where: { id: batch.id },
        data: {
          currentStage: targetStage,
          qcLaserPassed: phase === "CLOSED" ? true : batch.qcLaserPassed,
        },
      });
      await prisma.mesStageEvent.create({
        data: {
          batchId: batch.id,
          stage: targetStage,
          station:
            phase === "CLOSED"
              ? "بوابة التغليف والفحص النهائي"
              : "محطة التلبيس — إطلاق أمر التشغيل",
          operatorName: actorName,
          notesAr:
            phase === "CLOSED"
              ? `إغلاق أمر التشغيل ${workOrder.workOrderNumber} وجاهزية الدفعة للتسليم.`
              : `تحديث إطلاق أمر التشغيل ${workOrder.workOrderNumber} لصالة الإنتاج.`,
          notesEn: `Work order ${workOrder.workOrderNumber} transitioned to ${targetStage}.`,
        },
      });
    }
  }
}

const VALID_APPROVAL_STATUSES = new Set<ApprovalOrderStatus>([
  "SUBMITTED",
  "IN_REVIEW",
  "CORRECTION_REQUIRED",
  "AWAITING_APPROVAL",
  "APPROVED",
  "REJECTED",
]);

/**
 * SELF-HEALING RECONCILIATION 1 (OrderSubmission -> ApprovalOrderRecord + OrderDetailRecord):
 * Ensures every live non-demo submitted order in `OrderSubmission` ALWAYS exists in
 * `/approval` (`ApprovalOrderRecord`) and `/order-detail` (`OrderDetailRecord`), even if
 * demo reset routines or test fixtures previously cleared demo rows!
 */
export async function reconcileSubmissionsToApproval(): Promise<void> {
  const submissions = await prisma.orderSubmission.findMany({
    where: {
      isReferenceDemo: false,
      orderCode: { notIn: Array.from(PROTECTED_CANONICAL_CODES) },
    },
    orderBy: { submittedAt: "desc" },
    take: 40,
  });
  if (submissions.length === 0) return;

  const submissionCodes = submissions.map((s) => s.orderCode);
  const [existingApprovals, existingDetails] = await Promise.all([
    prisma.approvalOrderRecord.findMany({
      where: { orderCode: { in: submissionCodes } },
      select: { orderCode: true },
    }),
    prisma.orderDetailRecord.findMany({
      where: { orderCode: { in: submissionCodes } },
      select: { orderCode: true },
    }),
  ]);

  const approvalSet = new Set(existingApprovals.map((a) => a.orderCode));
  const detailSet = new Set(existingDetails.map((d) => d.orderCode));

  for (const sub of submissions) {
    const missingApproval = !approvalSet.has(sub.orderCode);
    const missingDetail = !detailSet.has(sub.orderCode);
    if (!missingApproval && !missingDetail) continue;

    const payDetails = (sub.paymentDetailsJson ?? {}) as Record<string, unknown>;
    const lines = Array.isArray(sub.linesSnapshotJson)
      ? (sub.linesSnapshotJson as unknown as SubmittedOrderContract["lines"])
      : [];
    if (lines.length === 0) continue;

    const contract: SubmittedOrderContract = {
      schemaVersion: sub.schemaVersion || ORDER_REVIEW_SCHEMA_VERSION,
      orderId: sub.orderCode,
      draftId: sub.draftCode,
      submittedAt: sub.submittedAt.toISOString(),
      submittedAtRiyadhAr: formatRiyadhTimestamp(sub.submittedAt),
      status: "submitted",
      isReferenceDemo: false,
      customer: {
        id: `cust-${sub.orderCode}`,
        name: sub.customerName,
        mobile: sub.customerMobile,
        city: sub.customerCity,
        address: sub.customerAddress,
      },
      distributorName: sub.distributorName,
      salesRepName: sub.salesRepName,
      lines,
      pricingSummary: {
        currency: "SAR",
        vatRate: CPQ_VAT_RATE,
        subtotalHalala: sub.subtotalHalala,
        vatHalala: sub.vatHalala,
        grandTotalHalala: sub.grandTotalHalala,
        recordedDepositHalala: sub.recordedDepositHalala,
        arithmeticRemainingHalala: Math.max(
          0,
          sub.grandTotalHalala - sub.recordedDepositHalala
        ),
        confirmedPaidHalala: sub.confirmedPaidHalala,
        confirmedUnpaidBalanceHalala: Math.max(
          0,
          sub.grandTotalHalala - sub.confirmedPaidHalala
        ),
        isEstimated: true,
      },
      advancePayment: {
        amountHalala: sub.recordedDepositHalala,
        method: (sub.paymentMethod || "none") as ReviewPaymentMethod | "none",
        referenceCode: sub.paymentReference,
        repName: typeof payDetails.repName === "string" ? payDetails.repName : null,
        handoverDate:
          typeof payDetails.handoverDate === "string" ? payDetails.handoverDate : null,
        notes: typeof payDetails.notes === "string" ? payDetails.notes : null,
        verificationStatus: (sub.paymentStatus || "NO_DEPOSIT") as ReviewPaymentStatus,
        verificationStatusLabelAr:
          typeof payDetails.verificationStatusLabelAr === "string"
            ? payDetails.verificationStatusLabelAr
            : "لا توجد دفعة مقدمة مسجلة",
        receiptMetadata:
          payDetails.receiptMetadata && typeof payDetails.receiptMetadata === "object"
            ? (payDetails.receiptMetadata as SubmittedOrderContract["advancePayment"]["receiptMetadata"])
            : null,
      },
      attachmentsMetadata: Array.isArray(sub.attachmentsMetaJson)
        ? (sub.attachmentsMetaJson as unknown as SubmittedOrderContract["attachmentsMetadata"])
        : [],
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        declaredAt: sub.submittedAt.toISOString(),
      },
      acknowledgedWarnings: [],
      notes: sub.notes ?? "",
      activityLog: [],
    };

    // Only upsert the table(s) that are actually missing so existing workflow progress is preserved
    if (missingApproval && missingDetail) {
      await syncSubmittedOrderToLifecycle(contract);
    } else if (missingApproval) {
      await syncSubmittedOrderToLifecycle(contract);
      // Restore non-SUBMITTED status if submission had already progressed
      if (VALID_APPROVAL_STATUSES.has(sub.status as ApprovalOrderStatus)) {
        await prisma.approvalOrderRecord.updateMany({
          where: { orderCode: sub.orderCode },
          data: { status: sub.status },
        });
      }
    } else if (missingDetail) {
      // Preserve existing approval row while recreating missing OrderDetailRecord
      const savedApproval = await prisma.approvalOrderRecord.findUnique({
        where: { orderCode: sub.orderCode },
      });
      await syncSubmittedOrderToLifecycle(contract);
      if (savedApproval) {
        await prisma.approvalOrderRecord.update({
          where: { orderCode: sub.orderCode },
          data: {
            status: savedApproval.status,
            reviewRecordJson: (savedApproval.reviewRecordJson ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
            approvalRecordJson: (savedApproval.approvalRecordJson ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
            approvedSnapshotJson: (savedApproval.approvedSnapshotJson ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
            generatedDoorsJson: (savedApproval.generatedDoorsJson ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
          },
        });
      }
    }
  }
}

/**
 * SELF-HEALING RECONCILIATION 2 (ApprovalOrderRecord APPROVED -> WorkOrderCatalogOrder):
 * Ensures every approved live order with generated door IDs ALWAYS appears in
 * `/work-orders` Creation Wizard (`WorkOrderCatalogOrder`), even after demo resets!
 */
export async function reconcileApprovedToWorkOrderCatalog(): Promise<void> {
  const approvedRows = await prisma.approvalOrderRecord.findMany({
    where: {
      status: "APPROVED",
      orderCode: { notIn: Array.from(PROTECTED_WO_CATALOG_CODES) },
    },
    orderBy: { updatedAt: "desc" },
    take: 30,
  });
  if (approvedRows.length === 0) return;

  const existingCatalog = await prisma.workOrderCatalogOrder.findMany({
    where: { orderCode: { in: approvedRows.map((r) => r.orderCode) } },
    select: { orderCode: true, approvalStatus: true },
  });
  const catalogMap = new Map(existingCatalog.map((c) => [c.orderCode, c.approvalStatus]));

  for (const row of approvedRows) {
    if (catalogMap.get(row.orderCode) === "APPROVED") continue;
    const generatedDoors = Array.isArray(row.generatedDoorsJson)
      ? (row.generatedDoorsJson as unknown as ApprovedDoorUnit[])
      : [];
    if (generatedDoors.length === 0) continue;

    const dto: ApprovalOrderDto = {
      orderCode: row.orderCode,
      status: "APPROVED",
      priority: row.priority as ApprovalOrderDto["priority"],
      scenarioTag: row.scenarioTag,
      customer: row.customerJson as unknown as ApprovalOrderDto["customer"],
      distributorName: row.distributorName,
      salesRepName: row.salesRepName,
      assignedCoordinatorName: row.assignedCoordinatorName,
      orderCreatedAt: row.orderCreatedAt.toISOString(),
      submittedAt: row.submittedAt.toISOString(),
      enteredQueueAt: row.enteredQueueAt.toISOString(),
      plannedDeliveryAt: row.plannedDeliveryAt ? row.plannedDeliveryAt.toISOString() : null,
      lines: (Array.isArray(row.linesJson) ? row.linesJson : []) as unknown as ApprovalLineItem[],
      paymentSummary: row.paymentSummaryJson as unknown as ApprovalPaymentSummary,
      reviewRecord: null,
      approvalRecord: row.approvalRecordJson
        ? (row.approvalRecordJson as unknown as ApprovalOrderDto["approvalRecord"])
        : null,
      approvedSnapshot: null,
      generatedDoors,
      materialAllocations: null,
      materialIssueOrder: null,
      shortageRecords: null,
      attachments: [],
      auditEvents: [],
    };
    await syncApprovedOrderToDownstreamFactory(dto);
  }
}

/**
 * BRIDGE 2C (Screen 06 Direct Approval -> Screen 07 + Screen 24 + Screen 08 + Screen 05):
 * When a Factory Manager approves an AWAITING_APPROVAL order directly inside Screen 06,
 * ensures unique door IDs exist and synchronizes downstream factory tables cleanly!
 */
export async function syncOrder360ApprovedToDownstream(params: {
  order: Order360Dto;
  approverName: string;
}): Promise<Order360Dto> {
  const { order, approverName } = params;
  if (PROTECTED_CANONICAL_CODES.has(order.orderCode)) return order;

  const nowIso = order.approvedAt ?? new Date().toISOString();

  // Ensure every ordered door has a unique generated Door ID if not yet generated
  let doorUnits = order.doorUnits;
  if (doorUnits.length === 0 && order.lines.length > 0) {
    const state = await prisma.approvalSystemState.upsert({
      where: { id: "singleton" },
      update: {},
      create: { id: "singleton", lastIssuedDoorSerial: 800, requireDepositPolicy: false },
    });
    let serial = state.lastIssuedDoorSerial;
    const generated: Order360Dto["doorUnits"] = [];
    for (const line of order.lines) {
      const cfg = line.configuration;
      const colorMeta = CPQ_COLORS[cfg.color];
      for (let i = 0; i < Math.max(1, line.quantity); i += 1) {
        serial += 1;
        generated.push({
          doorCode: `DR-${String(serial).padStart(6, "0")}`,
          lineId: line.lineId,
          modelCode: cfg.model,
          colorCode: cfg.color,
          colorNameAr: colorMeta?.nameAr ?? "بلوط فاتح",
          widthMm: cfg.openingWidthMm,
          heightMm: cfg.openingHeightMm,
          wallThicknessMm: cfg.wallThicknessMm,
          status: "WAITING_PRODUCTION",
          currentStation: "CLADDING",
          stationStates: {
            CLADDING: "WAITING",
            CUTTING: "NOT_STARTED",
            AUTO_LINE: "NOT_STARTED",
            FRAMES: "NOT_STARTED",
            PACKAGING: "NOT_STARTED",
          },
          qualityState: "PENDING",
          holdReasonAr: null,
          holdSinceAt: null,
          reworkReasonAr: null,
          lastActivityAt: nowIso,
          operations: [],
        });
      }
    }
    await prisma.approvalSystemState.update({
      where: { id: "singleton" },
      data: { lastIssuedDoorSerial: serial },
    });
    doorUnits = generated;
  }

  const lineById = new Map(order.lines.map((l) => [l.lineId, l]));
  const generatedApprovalDoors: ApprovedDoorUnit[] = doorUnits.map((d) => {
    const matchedLine = lineById.get(d.lineId) ?? order.lines[0];
    return {
      doorId: d.doorCode,
      orderCode: order.orderCode,
      lineId: d.lineId,
      modelCode: d.modelCode,
      colorCode: d.colorCode,
      colorNameAr: d.colorNameAr,
      widthMm: d.widthMm,
      heightMm: d.heightMm,
      wallThicknessMm: d.wallThicknessMm,
      approvedConfiguration: matchedLine?.configuration ?? {
        leafType: "single",
        openingWidthMm: d.widthMm,
        openingHeightMm: d.heightMm,
        wallThicknessMm: d.wallThicknessMm,
        model: d.modelCode,
        color: d.colorCode,
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    };
  });

  const subtotalHalala = order.lines.reduce((s, l) => s + l.lineTotalHalala, 0);
  const vatHalala = Math.round(subtotalHalala * CPQ_VAT_RATE);
  const totalHalala = subtotalHalala + vatHalala;

  const syntheticApproval: ApprovalOrderDto = {
    orderCode: order.orderCode,
    status: "APPROVED",
    priority: "normal",
    scenarioTag: "live_submitted_from_04",
    customer: {
      name: order.customer.name,
      mobile: order.customer.mobile,
      city: order.customer.city,
      address: order.customer.address,
      projectName: order.customer.projectName ?? null,
    },
    distributorName: order.distributorName,
    salesRepName: order.salesRepName,
    assignedCoordinatorName: "أ. ريم الشهري",
    orderCreatedAt: order.orderCreatedAt,
    submittedAt: order.submittedAt ?? order.orderCreatedAt,
    enteredQueueAt: order.submittedAt ?? order.orderCreatedAt,
    plannedDeliveryAt: order.plannedDeliveryAt,
    lines: order.lines,
    paymentSummary: {
      subtotalHalala,
      vatHalala,
      totalHalala,
      requiredDepositHalala: Math.round(totalHalala * 0.3),
      payments: order.payments.map((p) => ({
        paymentRef: p.paymentRef,
        amountHalala: p.amountHalala,
        method: p.method,
        methodLabelAr: p.methodLabelAr,
        status:
          p.status === "CONFIRMED"
            ? "CONFIRMED"
            : p.status === "REJECTED" || p.status === "CANCELLED"
              ? "REJECTED"
              : "PENDING_VERIFICATION",
        recordedAt: p.recordedAt,
        recordedBy: p.recordedBy,
        repName: p.repName,
        receiptFileName: p.receiptFileName,
        notesAr: p.notesAr,
      })),
    },
    reviewRecord: null,
    approvalRecord: {
      approvalId: `APR-${order.orderCode.slice(-4)}-${Date.now().toString().slice(-3)}`,
      decision: "APPROVED",
      approverName,
      decidedAt: nowIso,
      warningsAcknowledged: true,
      shortageAcknowledged: false,
      shortageHandlingNoteAr: null,
      rejectionReasonAr: null,
      approvedSpecVersionId: order.approvedSpec.activeVersion.versionId,
      productionReleaseHoldReasonAr: null,
    },
    approvedSnapshot: null,
    generatedDoors: generatedApprovalDoors,
    materialAllocations: null,
    materialIssueOrder: null,
    shortageRecords: null,
    attachments: [],
    auditEvents: [],
  };

  await prisma.approvalOrderRecord.updateMany({
    where: { orderCode: order.orderCode },
    data: {
      status: "APPROVED",
      generatedDoorsJson: generatedApprovalDoors as unknown as Prisma.InputJsonValue,
    },
  });

  await syncApprovedOrderToDownstreamFactory(syntheticApproval);
  await syncApprovalTransitionToWorkflow({
    order: syntheticApproval,
    status: "APPROVED",
    actorName: approverName,
    actorRole: "factory_manager",
    actorRoleLabelAr: "مدير المصنع",
    noteAr: "تم اعتماد الطلب مباشرة من شاشة تفاصيل الطلب (06) ومزامنته مع أوامر التشغيل وسير العمل.",
  });

  return {
    ...order,
    doorUnits,
  };
}
