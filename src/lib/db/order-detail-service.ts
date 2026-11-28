import QRCode from "qrcode";
import type { OrderDetailRecord } from "@prisma/client";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import {
  reconcileSubmissionsToApproval,
  syncOrder360ApprovedToDownstream,
} from "./order-lifecycle-sync";
import { seedOrderDetailData } from "../../../prisma/seed-order-detail";
import {
  computeOrder360Metrics,
  parseImportedOrder360Json,
  sanitizeOrder360ForRole,
} from "@/domain/order-detail/engine";
import { ORDER_DETAIL_ROLE_PERMISSIONS } from "@/domain/order-detail/constants";
import {
  ORDER_DETAIL_SCHEMA_VERSION,
  type Order360Attachment,
  type Order360AuditEvent,
  type Order360Customer,
  type Order360DocumentCard,
  type Order360DoorUnit,
  type Order360Dto,
  type Order360InternalComment,
  type Order360LifecycleStage,
  type Order360LineItem,
  type Order360Notification,
  type Order360Payment,
  type Order360Revision,
  type Order360StockAlert,
  type OrderDetailRoleKey,
} from "@/domain/order-detail/types";
import type { ManagedOrderDoorUnit, ManagedOrderStatus } from "@/domain/orders/types";
import { formatSarFromHalala } from "@/domain/cpq/config";
import { PAYMENT_METHOD_META } from "@/domain/payments/config";
import type { ComputedOrderFinancials } from "@/domain/payments/types";
import { loadFinanceLedgerByOrder } from "./finance-ledger-reader";
import { executePaymentsAction, PaymentsServiceError } from "./payments-service";

const ACTIVE_SALES_REP_ID = "rep-khaled";

export interface Order360ApiResponse {
  order: Order360Dto | null;
  outOfScope: boolean;
  outOfScopeMessageAr: string | null;
  notFound: boolean;
  availableScenarioOrders: Array<{
    orderCode: string;
    status: ManagedOrderStatus;
    customerName: string;
    labelAr: string;
  }>;
}

export type Order360ActionPayload =
  | { action: "APPROVE_ORDER"; role: OrderDetailRoleKey; noteAr?: string }
  | { action: "REQUEST_CORRECTION"; role: OrderDetailRoleKey; reasonAr: string }
  | {
      action: "CREATE_REVISION";
      role: OrderDetailRoleKey;
      reasonAr: string;
      descriptionAr: string;
      affectedLineIds: string[];
      proposedChangeAr?: string;
    }
  | {
      action: "RECORD_PAYMENT";
      role: OrderDetailRoleKey;
      amountHalala: number;
      method: "bank_transfer" | "cash_with_rep" | "pos_mada";
      receiptFileName?: string | null;
      notesAr?: string | null;
    }
  | {
      action: "CONFIRM_PAYMENT";
      role: OrderDetailRoleKey;
      paymentRef: string;
      noteAr?: string;
    }
  | {
      action: "ADD_INTERNAL_COMMENT";
      role: OrderDetailRoleKey;
      bodyAr: string;
      replyToId?: string | null;
    }
  | {
      action: "UPDATE_STOCK_ALERT";
      role: OrderDetailRoleKey;
      alertId: string;
      status: "OPEN_SHORTAGE" | "PO_FOLLOWUP" | "RESOLVED_RECEIVED";
      resolutionNoteAr?: string;
    }
  | {
      action: "SIMULATE_NOTIFICATION";
      role: OrderDetailRoleKey;
      notificationId?: string;
      titleAr?: string;
      channel?: "WhatsApp" | "البريد الإلكتروني" | "إشعار البوابة";
      messageBodyAr?: string;
    }
  | {
      action: "ADD_ATTACHMENT";
      role: OrderDetailRoleKey;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      kindAr: string;
      lineId?: string | null;
    }
  | {
      action: "DELETE_ATTACHMENT";
      role: OrderDetailRoleKey;
      attachmentId: string;
    }
  | {
      action: "IMPORT_JSON_ORDER";
      role: OrderDetailRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_ORDER_360";
      role: OrderDetailRoleKey;
    };

export class Order360ActionError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function enrichDoorsWithRealQrSvg(
  orderCode: string,
  doors: Order360DoorUnit[]
): Promise<Order360DoorUnit[]> {
  return Promise.all(
    doors.map(async (door) => {
      if (door.qrSvg && door.qrSvg.includes("<svg")) return door;
      const qrPayload = `SINDEAN|${orderCode}|${door.doorCode}|${door.lineId}|${door.modelCode}|${door.widthMm}x${door.heightMm}`;
      const svg = await QRCode.toString(qrPayload, {
        type: "svg",
        width: 112,
        margin: 1,
        color: { dark: "#171412", light: "#FFFFFF" },
      });
      return { ...door, qrSvg: svg };
    })
  );
}

function normalizeApprovedSpec(
  raw: unknown,
  fallbackLines: Order360LineItem[],
  fallbackDateIso: string
): Order360Dto["approvedSpec"] {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const existingActive = obj.activeVersion as Record<string, unknown> | undefined;
  if (
    existingActive &&
    typeof existingActive === "object" &&
    typeof existingActive.versionId === "string"
  ) {
    return {
      activeVersion: {
        versionId: existingActive.versionId,
        revisionCode:
          typeof existingActive.revisionCode === "string"
            ? existingActive.revisionCode
            : "R00",
        status: existingActive.status === "SUPERSEDED" ? "SUPERSEDED" : "ACTIVE",
        approvedAt:
          typeof existingActive.approvedAt === "string"
            ? existingActive.approvedAt
            : fallbackDateIso,
        approvedBy:
          typeof existingActive.approvedBy === "string"
            ? existingActive.approvedBy
            : "بانتظار الاعتماد",
        effectiveNoteAr:
          typeof existingActive.effectiveNoteAr === "string"
            ? existingActive.effectiveNoteAr
            : "",
        lines: Array.isArray(existingActive.lines)
          ? (existingActive.lines as Order360LineItem[])
          : fallbackLines,
      },
      previousVersions: Array.isArray(obj.previousVersions)
        ? (obj.previousVersions as Order360Dto["approvedSpec"]["previousVersions"])
        : [],
    };
  }

  return {
    activeVersion: {
      versionId:
        typeof obj.specVersion === "string" ? obj.specVersion : "UNAPPROVED-DRAFT",
      revisionCode: "R00",
      status: "ACTIVE",
      approvedAt:
        typeof obj.approvedAt === "string" ? obj.approvedAt : fallbackDateIso,
      approvedBy:
        typeof obj.approvedBy === "string"
          ? obj.approvedBy
          : "بانتظار الاعتماد النهائي في الشاشة 07",
      effectiveNoteAr:
        typeof obj.summaryAr === "string"
          ? obj.summaryAr
          : "الطلب بانتظار الاعتماد النهائي.",
      lines: Array.isArray(obj.lines)
        ? (obj.lines as Order360LineItem[])
        : fallbackLines,
    },
    previousVersions: [],
  };
}

function recordToDto(row: OrderDetailRecord): Order360Dto {
  const lines = Array.isArray(row.linesJson)
    ? (row.linesJson as unknown as Order360LineItem[])
    : [];
  const rawCust = (row.customerJson && typeof row.customerJson === "object"
    ? row.customerJson
    : {}) as Record<string, unknown>;
  const customer: Order360Customer = {
    name: typeof rawCust.name === "string" ? rawCust.name : "عميل سنديان",
    mobile: typeof rawCust.mobile === "string" ? rawCust.mobile : "—",
    city: typeof rawCust.city === "string" ? rawCust.city : "الرياض",
    address: typeof rawCust.address === "string" ? rawCust.address : "—",
    projectName: typeof rawCust.projectName === "string" ? rawCust.projectName : null,
  };

  return {
    schemaVersion: ORDER_DETAIL_SCHEMA_VERSION,
    orderCode: row.orderCode,
    status: row.status as ManagedOrderStatus,
    customer,
    distributorName: row.distributorName,
    salesRepId: row.salesRepId,
    salesRepName: row.salesRepName,
    orderCreatedAt: row.orderCreatedAt.toISOString(),
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    plannedDeliveryAt: row.plannedDeliveryAt ? row.plannedDeliveryAt.toISOString() : null,
    deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
    lifecycleStages: Array.isArray(row.lifecycleEventsJson)
      ? (row.lifecycleEventsJson as unknown as Order360LifecycleStage[])
      : [],
    lines,
    doorUnits: Array.isArray(row.doorUnitsJson)
      ? (row.doorUnitsJson as unknown as Order360DoorUnit[])
      : [],
    approvedSpec: normalizeApprovedSpec(
      row.approvedSpecJson,
      lines,
      row.orderCreatedAt.toISOString()
    ),
    revisions: Array.isArray(row.revisionsJson)
      ? (row.revisionsJson as unknown as Order360Revision[])
      : [],
    payments: Array.isArray(row.paymentsJson)
      ? (row.paymentsJson as unknown as Order360Payment[])
      : [],
    attachments: Array.isArray(row.attachmentsJson)
      ? (row.attachmentsJson as unknown as Order360Attachment[])
      : [],
    documents: Array.isArray(row.documentsJson)
      ? (row.documentsJson as unknown as Order360DocumentCard[])
      : [],
    customerNotifications: Array.isArray(row.notificationsJson)
      ? (row.notificationsJson as unknown as Order360Notification[])
      : [],
    internalComments: Array.isArray(row.internalCommentsJson)
      ? (row.internalCommentsJson as unknown as Order360InternalComment[])
      : [],
    auditEvents: Array.isArray(row.auditEventsJson)
      ? (row.auditEventsJson as unknown as Order360AuditEvent[])
      : [],
    stockAlerts: Array.isArray(row.stockAlertsJson)
      ? (row.stockAlertsJson as unknown as Order360StockAlert[])
      : [],
  };
}

async function persistOrder360Dto(dto: Order360Dto): Promise<void> {
  // Never store bloated SVG strings inside PostgreSQL JSON; QR SVGs are generated deterministically on read.
  const strippedDoors = dto.doorUnits.map((d) => {
    const rest = { ...d };
    delete rest.qrSvg;
    return rest;
  });

  await prisma.orderDetailRecord.upsert({
    where: { orderCode: dto.orderCode },
    update: {
      status: dto.status,
      customerJson: dto.customer as unknown as object,
      distributorName: dto.distributorName,
      salesRepId: dto.salesRepId,
      salesRepName: dto.salesRepName,
      orderCreatedAt: new Date(dto.orderCreatedAt),
      submittedAt: dto.submittedAt ? new Date(dto.submittedAt) : null,
      approvedAt: dto.approvedAt ? new Date(dto.approvedAt) : null,
      plannedDeliveryAt: dto.plannedDeliveryAt ? new Date(dto.plannedDeliveryAt) : null,
      deliveredAt: dto.deliveredAt ? new Date(dto.deliveredAt) : null,
      lifecycleEventsJson: dto.lifecycleStages as unknown as object,
      linesJson: dto.lines as unknown as object,
      doorUnitsJson: strippedDoors as unknown as object,
      approvedSpecJson: dto.approvedSpec as unknown as object,
      revisionsJson: dto.revisions as unknown as object,
      paymentsJson: dto.payments as unknown as object,
      attachmentsJson: dto.attachments as unknown as object,
      documentsJson: dto.documents as unknown as object,
      notificationsJson: dto.customerNotifications as unknown as object,
      internalCommentsJson: dto.internalComments as unknown as object,
      auditEventsJson: dto.auditEvents as unknown as object,
      stockAlertsJson: dto.stockAlerts as unknown as object,
    },
    create: {
      orderCode: dto.orderCode,
      status: dto.status,
      customerJson: dto.customer as unknown as object,
      distributorName: dto.distributorName,
      salesRepId: dto.salesRepId,
      salesRepName: dto.salesRepName,
      orderCreatedAt: new Date(dto.orderCreatedAt),
      submittedAt: dto.submittedAt ? new Date(dto.submittedAt) : null,
      approvedAt: dto.approvedAt ? new Date(dto.approvedAt) : null,
      plannedDeliveryAt: dto.plannedDeliveryAt ? new Date(dto.plannedDeliveryAt) : null,
      deliveredAt: dto.deliveredAt ? new Date(dto.deliveredAt) : null,
      lifecycleEventsJson: dto.lifecycleStages as unknown as object,
      linesJson: dto.lines as unknown as object,
      doorUnitsJson: strippedDoors as unknown as object,
      approvedSpecJson: dto.approvedSpec as unknown as object,
      revisionsJson: dto.revisions as unknown as object,
      paymentsJson: dto.payments as unknown as object,
      attachmentsJson: dto.attachments as unknown as object,
      documentsJson: dto.documents as unknown as object,
      notificationsJson: dto.customerNotifications as unknown as object,
      internalCommentsJson: dto.internalComments as unknown as object,
      auditEventsJson: dto.auditEvents as unknown as object,
      stockAlertsJson: dto.stockAlerts as unknown as object,
    },
  });
}

async function hydrateFromOtherTables(orderCode: string): Promise<Order360Dto | null> {
  // 1. Try OrderSubmission (from Screen 04)
  const sub = await prisma.orderSubmission.findUnique({ where: { orderCode } });
  if (sub) {
    const synthesized = {
      orderId: sub.orderCode,
      submittedAt: sub.submittedAt.toISOString(),
      customer: {
        name: sub.customerName,
        mobile: sub.customerMobile,
        city: sub.customerCity,
        address: sub.customerAddress,
      },
      distributorName: sub.distributorName,
      salesRepName: sub.salesRepName,
      notes: sub.notes ?? "",
      lines: sub.linesSnapshotJson,
      advancePayment: {
        amountHalala: sub.recordedDepositHalala,
        method: sub.paymentMethod,
      },
    };
    const parsed = parseImportedOrder360Json(JSON.stringify(synthesized));
    if (parsed.ok) {
      const dto = parsed.order;
      await persistOrder360Dto(dto);
      return dto;
    }
  }

  // 2. Try ManagedOrder (from Screen 05)
  const managed = await prisma.managedOrder.findUnique({ where: { orderCode } });
  if (!managed) return null;

  const rawDoors = (managed.doorsJson as unknown as ManagedOrderDoorUnit[]) ?? [];
  const totalDoors = Math.max(1, managed.totalDoors || rawDoors.length || 1);
  const unitPrice = Math.round(managed.subtotalHalala / totalDoors);

  const lines: Order360LineItem[] = [
    {
      lineId: "LN-01",
      quantity: totalDoors,
      locationNote: managed.projectName ?? `مشروع ${managed.customerName}`,
      notes: "مُحمل آلياً من سجل الطلبات الرئيسي (الشاشة 05).",
      unitTotalHalala: unitPrice,
      lineTotalHalala: managed.subtotalHalala,
      configuration: {
        leafType: "single",
        openingWidthMm: rawDoors[0]?.widthMm ?? 900,
        openingHeightMm: rawDoors[0]?.heightMm ?? 2100,
        wallThicknessMm: 150,
        model: rawDoors[0]?.modelCode ?? "FLAT",
        color: "light_oak",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];

  const doorUnits: Order360DoorUnit[] = rawDoors.map((d) => ({
    doorCode: d.doorCode,
    lineId: "LN-01",
    modelCode: d.modelCode,
    colorCode: d.modelCode === "LINE-H" ? "natural_teak" : d.modelCode === "GLASS-S" ? "snow_white" : "light_oak",
    colorNameAr: d.colorNameAr,
    widthMm: d.widthMm,
    heightMm: d.heightMm,
    wallThicknessMm: 150,
    status: d.status,
    currentStation: d.status === "READY" ? "FINISHED" : "CLADDING",
    stationStates:
      d.status === "READY"
        ? { CLADDING: "COMPLETED", CUTTING: "COMPLETED", AUTO_LINE: "COMPLETED", FRAMES: "COMPLETED", PACKAGING: "COMPLETED" }
        : d.status === "ON_HOLD"
          ? { CLADDING: "COMPLETED", CUTTING: "ON_HOLD", AUTO_LINE: "NOT_STARTED", FRAMES: "NOT_STARTED", PACKAGING: "NOT_STARTED" }
          : d.status === "REWORK"
            ? { CLADDING: "REWORK", CUTTING: "COMPLETED", AUTO_LINE: "COMPLETED", FRAMES: "COMPLETED", PACKAGING: "COMPLETED" }
            : d.status === "IN_STATION"
              ? { CLADDING: "COMPLETED", CUTTING: "IN_PROGRESS", AUTO_LINE: "NOT_STARTED", FRAMES: "NOT_STARTED", PACKAGING: "NOT_STARTED" }
              : { CLADDING: "WAITING", CUTTING: "NOT_STARTED", AUTO_LINE: "NOT_STARTED", FRAMES: "NOT_STARTED", PACKAGING: "NOT_STARTED" },
    qualityState: d.status === "READY" ? "PASSED" : d.status === "REWORK" ? "REWORK" : "PENDING",
    holdReasonAr: d.status === "ON_HOLD" ? managed.issueSummaryAr ?? "توقف تشغيلي مسجل من لوحة الإنتاج." : null,
    holdSinceAt: d.status === "ON_HOLD" ? managed.lastActivityAt.toISOString() : null,
    reworkReasonAr: d.status === "REWORK" ? managed.issueSummaryAr ?? "إعادة عمل مسجلة بعد فحص الجودة." : null,
    lastActivityAt: managed.lastActivityAt.toISOString(),
    operations: [],
  }));

  const payments: Order360Payment[] = [];
  if (managed.confirmedPaymentsHalala > 0) {
    payments.push({
      paymentRef: `PAY-${managed.orderCode}-01`,
      amountHalala: managed.confirmedPaymentsHalala,
      method: "bank_transfer",
      methodLabelAr: "تحويل بنكي",
      recordedAt: managed.orderCreatedAt.toISOString(),
      recordedBy: managed.salesRepName ?? "المبيعات",
      repName: managed.salesRepName,
      status: "CONFIRMED",
      confirmedAt: managed.orderCreatedAt.toISOString(),
      confirmedBy: "م. عبدالكريم السديري",
      receiptFileName: null,
      notesAr: "دفعة مؤكدة الاستلام من سجل الطلب.",
    });
  }
  if (managed.pendingPaymentsHalala > 0) {
    payments.push({
      paymentRef: `PAY-${managed.orderCode}-02`,
      amountHalala: managed.pendingPaymentsHalala,
      method: "cash_with_rep",
      methodLabelAr: "نقد مع المندوب",
      recordedAt: managed.lastActivityAt.toISOString(),
      recordedBy: managed.salesRepName ?? "المندوب",
      repName: managed.salesRepName,
      status: "PENDING_VERIFICATION",
      confirmedAt: null,
      confirmedBy: null,
      receiptFileName: null,
      notesAr: managed.paymentNoteAr ?? "دفعة بانتظار التحقق المالي.",
    });
  }

  const stageOrder: ManagedOrderStatus[] = [
    "DRAFT",
    "SUBMITTED",
    "IN_REVIEW",
    "AWAITING_APPROVAL",
    "APPROVED",
    "IN_PRODUCTION",
    "READY",
    "DELIVERED",
  ];
  const stageLabels: Record<string, string> = {
    DRAFT: "مسودة",
    SUBMITTED: "مرسل",
    IN_REVIEW: "قيد المراجعة",
    AWAITING_APPROVAL: "بانتظار الاعتماد",
    APPROVED: "معتمد",
    IN_PRODUCTION: "قيد الإنتاج",
    READY: "جاهز",
    DELIVERED: "تم التسليم",
  };
  const currentIdx = Math.max(0, stageOrder.indexOf(managed.status as ManagedOrderStatus));
  const lifecycleStages: Order360LifecycleStage[] = stageOrder.map((code, i) => ({
    stageCode: code,
    labelAr: stageLabels[code] ?? code,
    state: i < currentIdx ? "completed" : i === currentIdx ? "current" : "upcoming",
    occurredAt: i <= currentIdx ? managed.lastActivityAt.toISOString() : null,
    plannedAt: code === "DELIVERED" && managed.deliveryDate ? managed.deliveryDate.toISOString() : null,
    actorName: i <= currentIdx ? managed.lastActivityActor : null,
    actorRole: null,
    notesAr: i === currentIdx ? managed.lastActivityTitleAr : null,
  }));

  const hydrated: Order360Dto = {
    schemaVersion: ORDER_DETAIL_SCHEMA_VERSION,
    orderCode: managed.orderCode,
    status: managed.status as ManagedOrderStatus,
    customer: {
      name: managed.customerName,
      mobile: managed.customerMobile,
      city: managed.customerCity,
      address: `${managed.customerCity} — موقع المشروع`,
      projectName: managed.projectName,
    },
    distributorName: managed.distributorName,
    salesRepId: managed.salesRepId,
    salesRepName: managed.salesRepName,
    orderCreatedAt: managed.orderCreatedAt.toISOString(),
    submittedAt: managed.orderCreatedAt.toISOString(),
    approvedAt: currentIdx >= 4 ? managed.orderCreatedAt.toISOString() : null,
    plannedDeliveryAt: managed.deliveryDate ? managed.deliveryDate.toISOString() : null,
    deliveredAt: managed.deliveredAt ? managed.deliveredAt.toISOString() : null,
    lifecycleStages,
    lines,
    doorUnits,
    approvedSpec: {
      activeVersion: {
        versionId: `SPEC-${managed.orderCode}-V1`,
        revisionCode: "R01",
        status: "ACTIVE",
        approvedAt: managed.orderCreatedAt.toISOString(),
        approvedBy: currentIdx >= 4 ? "م. عبدالكريم السديري" : "قيد المراجعة",
        effectiveNoteAr: "مواصفات الطلب المربوطة بسجل الطلبات الرئيسي.",
        lines,
      },
      previousVersions: [],
    },
    revisions: [],
    payments,
    attachments: [],
    documents: [
      {
        id: `DOC-QR-${managed.orderCode}`,
        docType: "qr_labels",
        titleAr: `ملصقات QR للأبواب (${doorUnits.length})`,
        referenceCode: `QR-${managed.orderCode}`,
        createdAt: managed.orderCreatedAt.toISOString(),
        statusAr: "جاهزة للطباعة",
        summaryAr: "رموز QR حقيقية لكل باب في الطلب.",
        linkedRoute: null,
      },
      {
        id: `DOC-STMT-${managed.orderCode}`,
        docType: "account_statement",
        titleAr: "كشف الحساب المالي للطلب",
        referenceCode: `STMT-${managed.orderCode}`,
        createdAt: managed.lastActivityAt.toISOString(),
        statusAr: "محدث تلقائياً",
        summaryAr: "ملخص المبالغ والدفعات المؤكدة والمعلقة.",
        linkedRoute: null,
      },
    ],
    customerNotifications: [],
    internalComments: [],
    auditEvents: [
      {
        eventId: `AUD-${managed.orderCode}-1`,
        category: "status",
        titleAr: managed.lastActivityTitleAr,
        descriptionAr: managed.issueSummaryAr ?? "تحديث مسجل من لوحة إدارة الطلبات.",
        actorName: managed.lastActivityActor,
        actorRoleAr: "نظام الطلبات",
        occurredAt: managed.lastActivityAt.toISOString(),
        entityRef: managed.orderCode,
        beforeValueAr: null,
        afterValueAr: managed.status,
      },
    ],
    stockAlerts: [],
  };

  await persistOrder360Dto(hydrated);
  return hydrated;
}

async function ensureSeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  const count = await prisma.orderDetailRecord.count();
  if (count === 0) {
    await seedOrderDetailData(prisma, false);
  }
}

const LEDGER_METHOD_TO_ORDER360: Record<string, Order360Payment["method"]> = {
  BANK_TRANSFER: "bank_transfer",
  CASH_WITH_REP: "cash_with_rep",
  CASH_AT_FACTORY: "cash_with_rep",
  POS_MADA: "pos_mada",
};

const LEDGER_STATUS_TO_ORDER360: Record<string, Order360Payment["status"]> = {
  CONFIRMED: "CONFIRMED",
  PENDING_CONFIRMATION: "PENDING_VERIFICATION",
  REJECTED: "REJECTED",
  CANCELLED_BEFORE_CONFIRMATION: "CANCELLED",
};

function mapLedgerPaymentsToOrder360(ledger: ComputedOrderFinancials): Order360Payment[] {
  return ledger.payments.map((p) => ({
    paymentRef: p.paymentId,
    amountHalala: p.amountMinor,
    method: LEDGER_METHOD_TO_ORDER360[p.method] ?? "bank_transfer",
    methodLabelAr: PAYMENT_METHOD_META[p.method]?.labelAr ?? p.method,
    recordedAt: p.recordedAt,
    recordedBy: p.recordedBy,
    repName: p.salesRepName,
    status: LEDGER_STATUS_TO_ORDER360[p.verificationStatus] ?? "PENDING_VERIFICATION",
    confirmedAt: p.confirmedAt,
    confirmedBy: p.confirmedBy,
    receiptFileName: p.receiptMetadata?.fileName ?? null,
    notesAr: p.notesAr,
  }));
}

export async function getOrder360Detail(params: {
  orderCode: string;
  role: OrderDetailRoleKey;
  salesRepId?: string | null;
  actorName?: string | null;
}): Promise<Order360ApiResponse> {
  await ensureSeeded();
  await reconcileSubmissionsToApproval();

  const normalizedCode = params.orderCode.trim() || "ORD-2026-0042";
  const canonicalCodes = ["ORD-2026-0042", "ORD-2026-0046", "ORD-2026-0053"];
  const [allSeeded, recentLive] = await Promise.all([
    prisma.orderDetailRecord.findMany({
      where: { orderCode: { in: canonicalCodes } },
      orderBy: { orderCode: "asc" },
    }),
    prisma.orderDetailRecord.findMany({
      where: { orderCode: { notIn: canonicalCodes } },
      orderBy: { orderCreatedAt: "desc" },
      take: 6,
    }),
  ]);

  const scenarioLabels: Record<string, string> = {
    "ORD-2026-0042": "الطلب المرجعي قيد الإنتاج (7/12 جاهز · دفعة معلقة · عجز مخزون)",
    "ORD-2026-0046": "بانتظار اعتماد مدير المصنع (السيناريو 2)",
    "ORD-2026-0053": "قيد المراجعة الفنية — طلب تصحيح (السيناريو 3)",
  };

  const availableScenarioOrders = [...recentLive, ...allSeeded].map((r) => {
    const cust = r.customerJson as unknown as Order360Customer;
    return {
      orderCode: r.orderCode,
      status: r.status as ManagedOrderStatus,
      customerName: cust.name,
      labelAr: scenarioLabels[r.orderCode] ?? `${r.orderCode} — ${cust.name}`,
    };
  });

  const row = await prisma.orderDetailRecord.findUnique({
    where: { orderCode: normalizedCode },
  });

  let dto: Order360Dto | null = row ? recordToDto(row) : await hydrateFromOtherTables(normalizedCode);

  if (!dto) {
    return {
      order: null,
      outOfScope: false,
      outOfScopeMessageAr: null,
      notFound: true,
      availableScenarioOrders,
    };
  }

  // Strict Sales Rep scope isolation (dynamically derived from authenticated session when present)
  const effectiveSalesRepId = params.salesRepId?.trim() || ACTIVE_SALES_REP_ID;
  if (params.role === "sales_rep" && dto.salesRepId && dto.salesRepId !== effectiveSalesRepId) {
    return {
      order: null,
      outOfScope: true,
      outOfScopeMessageAr: `الطلب ${dto.orderCode} خارج نطاق صلاحياتك كمندوب مبيعات — تعرض طلباتك فقط (${params.actorName ?? "حساب المندوب النشط"}).`,
      notFound: false,
      availableScenarioOrders,
    };
  }

  // Generate REAL scannable QR SVG strings for every individual door unit
  const enrichedDoors = await enrichDoorsWithRealQrSvg(dto.orderCode, dto.doorUnits);
  dto = { ...dto, doorUnits: enrichedDoors };

  // P0-3: money comes from the Screen 15 finance ledger, never from the drifting
  // `paymentsJson` projection (pending payments can never reduce the unpaid balance).
  const ledger = (await loadFinanceLedgerByOrder()).get(dto.orderCode);
  if (ledger) {
    dto = { ...dto, payments: mapLedgerPaymentsToOrder360(ledger) };
  }

  // STRICT SERVER-SIDE ROLE SANITIZATION (strips internalComments & internal ops for distributor/customer)
  const sanitized = sanitizeOrder360ForRole(dto, params.role);

  return {
    order: sanitized,
    outOfScope: false,
    outOfScopeMessageAr: null,
    notFound: false,
    availableScenarioOrders,
  };
}

export async function executeOrder360Action(
  orderCode: string,
  payload: Order360ActionPayload
): Promise<{ order: Order360Dto; messageAr: string }> {
  await ensureSeeded();

  const perms = ORDER_DETAIL_ROLE_PERMISSIONS[payload.role];
  if (!perms) {
    throw new Order360ActionError("دور المستخدم غير معروف.", 400);
  }

  if (payload.action === "RESET_ORDER_360") {
    await seedOrderDetailData(prisma, true);
    // Also restore canonical ManagedOrder status/payments if present
    await prisma.managedOrder
      .updateMany({
        where: { orderCode: "ORD-2026-0042" },
        data: { confirmedPaymentsHalala: 1000000, pendingPaymentsHalala: 500000, status: "IN_PRODUCTION" },
      })
      .catch(() => undefined);
    await prisma.managedOrder
      .updateMany({
        where: { orderCode: "ORD-2026-0046" },
        data: { status: "AWAITING_APPROVAL", confirmedPaymentsHalala: 0, pendingPaymentsHalala: 600000 },
      })
      .catch(() => undefined);
    const refreshed = await getOrder360Detail({ orderCode, role: payload.role });
    if (!refreshed.order) throw new Order360ActionError("تعذر إعادة التعيين.", 500);
    return { order: refreshed.order, messageAr: "تمت إعادة تعيين بيانات تفاصيل الطلب التجريبية بنجاح." };
  }

  if (payload.action === "IMPORT_JSON_ORDER") {
    const parsed = parseImportedOrder360Json(payload.rawJson);
    if (!parsed.ok) {
      throw new Order360ActionError(parsed.errorAr, 400);
    }
    await persistOrder360Dto(parsed.order);
    const loaded = await getOrder360Detail({
      orderCode: parsed.order.orderCode,
      role: payload.role,
    });
    if (!loaded.order) throw new Order360ActionError("تعذر تحميل الطلب المستورد.", 500);
    return {
      order: loaded.order,
      messageAr: `تم استيراد الطلب ${parsed.order.orderCode} بنجاح دون اختلاق سجلات إنتاج.`,
    };
  }

  const row = await prisma.orderDetailRecord.findUnique({ where: { orderCode } });
  let order = row ? recordToDto(row) : await hydrateFromOtherTables(orderCode);
  if (!order) {
    throw new Order360ActionError(`الطلب ${orderCode} غير موجود.`, 404);
  }

  const nowIso = new Date().toISOString();
  const nextEventId = () => `AUD-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

  switch (payload.action) {
    case "APPROVE_ORDER": {
      if (!perms.canApproveOrder) {
        throw new Order360ActionError(
          "صلاحية اعتماد الطلب حصرية لمدير المصنع فقط.",
          403
        );
      }
      if (order.status !== "AWAITING_APPROVAL") {
        throw new Order360ActionError(
          `لا يمكن اعتماد الطلب في حالته الحالية (${order.status}) — الاعتماد متاح فقط لحالة «بانتظار الاعتماد».`,
          409
        );
      }

      const prevStatus = order.status;
      const newSpecId = `SPEC-${order.orderCode.replace(/^ORD-\d{4}-0*/, "ORD")}-V1`;
      order = {
        ...order,
        status: "APPROVED",
        approvedAt: nowIso,
        lifecycleStages: order.lifecycleStages.map((s) => {
          if (s.stageCode === "AWAITING_APPROVAL") {
            return { ...s, state: "completed", occurredAt: s.occurredAt ?? nowIso };
          }
          if (s.stageCode === "APPROVED") {
            return {
              ...s,
              state: "current",
              occurredAt: nowIso,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              notesAr: payload.noteAr?.trim() || "تم اعتماد الطلب وتجميد لقطة المواصفات المعتمدة.",
            };
          }
          return s;
        }),
        approvedSpec: {
          activeVersion: {
            versionId: newSpecId,
            revisionCode: "R01",
            status: "ACTIVE",
            approvedAt: nowIso,
            approvedBy: `${perms.actorName} (${perms.titleAr})`,
            effectiveNoteAr:
              "لقطة معتمدة ومجمّدة فور اعتماد مدير المصنع — غير قابلة للتعديل المباشر.",
            lines: order.lines,
          },
          previousVersions: order.approvedSpec.previousVersions,
        },
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "status",
            titleAr: `اعتماد الطلب ${order.orderCode} وتجميد المواصفات ${newSpecId}`,
            descriptionAr:
              payload.noteAr?.trim() || "تم اعتماد الطلب رسمياً من مدير المصنع.",
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: order.orderCode,
            beforeValueAr: prevStatus,
            afterValueAr: "APPROVED",
          },
          ...order.auditEvents,
        ],
      };

      order = await syncOrder360ApprovedToDownstream({
        order,
        approverName: perms.actorName,
      });

      await persistOrder360Dto(order);
      await prisma.managedOrder
        .updateMany({
          where: { orderCode: order.orderCode },
          data: {
            status: "APPROVED",
            lastActivityAt: new Date(nowIso),
            lastActivityTitleAr: `اعتماد الطلب وتجميد لقطة المواصفات ${newSpecId}`,
            lastActivityActor: perms.actorName,
          },
        })
        .catch(() => undefined);

      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: `تم اعتماد الطلب ${order.orderCode} وتجميد لقطة المواصفات ${newSpecId} بنجاح.`,
      };
    }

    case "REQUEST_CORRECTION": {
      if (!perms.canRequestCorrection) {
        throw new Order360ActionError(
          "طلب التصحيح متاح لمنسق الطلبات أو مدير المصنع فقط.",
          403
        );
      }
      if (!["SUBMITTED", "IN_REVIEW", "AWAITING_APPROVAL"].includes(order.status)) {
        throw new Order360ActionError(
          "لا يمكن طلب تصحيح بعد دخول الطلب مرحلة الاعتماد أو الإنتاج — استخدم فتح مراجعة رسمية.",
          409
        );
      }
      const reason = payload.reasonAr.trim();
      if (reason.length < 5) {
        throw new Order360ActionError(
          "يجب إدخال سبب واضح ومحدد لطلب التصحيح (5 أحرف على الأقل).",
          400
        );
      }

      const prevStatus = order.status;
      order = {
        ...order,
        status: "CORRECTION_REQUIRED",
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "status",
            titleAr: "إصدار طلب تصحيح على الطلب",
            descriptionAr: reason,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: order.orderCode,
            beforeValueAr: prevStatus,
            afterValueAr: "CORRECTION_REQUIRED",
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      await prisma.managedOrder
        .updateMany({
          where: { orderCode: order.orderCode },
          data: {
            status: "CORRECTION_REQUIRED",
            lastActivityAt: new Date(nowIso),
            lastActivityTitleAr: `مطلوب تصحيح: ${reason}`,
            lastActivityActor: perms.actorName,
          },
        })
        .catch(() => undefined);

      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: "تم تحويل الطلب إلى «مطلوب تصحيح» وتوثيق السبب في سجل العمليات.",
      };
    }

    case "CREATE_REVISION": {
      if (!perms.canCreateRevision) {
        throw new Order360ActionError("ليس لديك صلاحية فتح مراجعة جديدة.", 403);
      }
      const reason = payload.reasonAr.trim();
      const desc = payload.descriptionAr.trim();
      if (reason.length < 4 || desc.length < 5) {
        throw new Order360ActionError("يرجى إدخال سبب ووصف واضحين للمراجعة الجديدة.", 400);
      }

      const nextNum = order.revisions.length + 1;
      const revCode = `R${String(nextNum).padStart(2, "0")}`;
      const affected = payload.affectedLineIds.length > 0 ? payload.affectedLineIds : ["LN-01"];

      const newRev: Order360Revision = {
        revisionCode: revCode,
        createdAt: nowIso,
        createdBy: `${perms.actorName} (${perms.titleAr})`,
        reasonAr: reason,
        descriptionAr: desc,
        affectedLineIds: affected,
        status: "SUBMITTED",
        decisionBy: null,
        decisionAt: null,
        productionImpactAr:
          "بانتظار تقييم مدير الإنتاج ومدير المصنع — لا تُعدَّل لقطة المواصفات المعتمدة الحالية حتى اعتماد المراجعة رسمياً.",
        diffs: affected.map((lineId) => ({
          lineId,
          fieldAr: "تعديل مقترح",
          beforeValueAr: `المواصفات المعتمدة (${order!.approvedSpec.activeVersion.versionId})`,
          afterValueAr: payload.proposedChangeAr?.trim() || desc,
          impactNoteAr: "تحت المراجعة — لم يُطبّق على خط الإنتاج بعد",
        })),
      };

      // STRICT INVARIANT: approvedSpec.activeVersion is NEVER mutated when opening a new revision!
      order = {
        ...order,
        revisions: [newRev, ...order.revisions],
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "revision",
            titleAr: `فتح مراجعة جديدة ${revCode} (بانتظار التقييم)`,
            descriptionAr: `${reason} — بقيت لقطة المواصفات المعتمدة ${order.approvedSpec.activeVersion.versionId} محمية دون تعديل.`,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: revCode,
            beforeValueAr: order.approvedSpec.activeVersion.versionId,
            afterValueAr: `${revCode} (مقدمة للمراجعة)`,
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: `تم إنشاء المراجعة ${revCode} بحالة «مقدمة للمراجعة» مع بقاء المواصفات المعتمدة محمية.`,
      };
    }

    case "RECORD_PAYMENT": {
      if (!perms.canRecordPayment) {
        throw new Order360ActionError("ليس لديك صلاحية تسجيل دفعة جديدة.", 403);
      }
      if (!Number.isFinite(payload.amountHalala) || payload.amountHalala <= 0) {
        throw new Order360ActionError("يجب أن يكون مبلغ الدفعة أكبر من صفر.", 400);
      }

      const paySeq = order.payments.length + 1;
      const payRef = `PAY-${order.orderCode.replace("ORD-", "")}-${String(paySeq).padStart(2, "0")}`;
      const methodLabelAr =
        payload.method === "cash_with_rep"
          ? "نقد مع المندوب"
          : payload.method === "pos_mada"
            ? "شبكة / نقاط بيع"
            : "تحويل بنكي";

      // STRICT FINANCIAL INVARIANT: Newly recorded payments ALWAYS start as PENDING_VERIFICATION!
      const newPay: Order360Payment = {
        paymentRef: payRef,
        amountHalala: Math.round(payload.amountHalala),
        method: payload.method,
        methodLabelAr,
        recordedAt: nowIso,
        recordedBy: perms.actorName,
        repName: payload.method === "cash_with_rep" ? order.salesRepName ?? perms.actorName : null,
        status: "PENDING_VERIFICATION",
        confirmedAt: null,
        confirmedBy: null,
        receiptFileName: payload.receiptFileName ?? null,
        notesAr:
          payload.notesAr?.trim() ||
          "دفعة مسجلة بانتظار التحقق وتأكيد الاستلام من مدير المصنع — لا تُخصم من الرصيد المؤكد قبل التأكيد.",
      };

      order = {
        ...order,
        payments: [...order.payments, newPay],
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "payment",
            titleAr: `تسجيل دفعة جديدة ${payRef} (${formatSarFromHalala(newPay.amountHalala)})`,
            descriptionAr: `الطريقة: ${methodLabelAr} — بانتظار التحقق المالي (غير مخصومة من المتبقي المؤكد).`,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: payRef,
            beforeValueAr: null,
            afterValueAr: `بانتظار التحقق (${formatSarFromHalala(newPay.amountHalala)})`,
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      const metrics = computeOrder360Metrics(order);
      await prisma.managedOrder
        .updateMany({
          where: { orderCode: order.orderCode },
          data: {
            confirmedPaymentsHalala: metrics.confirmedPaidHalala,
            pendingPaymentsHalala: metrics.pendingPaymentsHalala,
          },
        })
        .catch(() => undefined);

      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: `تم تسجيل الدفعة ${payRef} بحالة «بانتظار التحقق» دون خصمها من المتبقي المؤكد حتى تأكيد الاستلام.`,
      };
    }

    case "CONFIRM_PAYMENT": {
      if (!perms.canConfirmPayment) {
        throw new Order360ActionError(
          "تأكيد استلام المدفوعات صلاحية حصرية لمدير المصنع فقط.",
          403
        );
      }
      // P0-3: for any order tracked in the Screen 15 finance ledger, confirmation MUST go through
      // the Finance service (atomic double-confirm guard + audit + portal/dashboard sync). Editing
      // the `paymentsJson` projection here is what produced the live ledger drift.
      const ledgerForOrder = (await loadFinanceLedgerByOrder()).get(order.orderCode);
      if (ledgerForOrder) {
        const projectionTarget = order.payments.find((p) => p.paymentRef === payload.paymentRef);
        const ledgerTarget =
          ledgerForOrder.payments.find((p) => p.paymentId === payload.paymentRef) ??
          // Legacy projection reference (e.g. PAY-2026-0042-02): resolve to the matching ledger entry
          (projectionTarget
            ? (ledgerForOrder.payments.find(
                (p) =>
                  p.amountMinor === projectionTarget.amountHalala &&
                  p.verificationStatus === "PENDING_CONFIRMATION"
              ) ??
              // Already confirmed in the ledger → Finance returns 409 (idempotency), never a silent re-confirm
              ledgerForOrder.payments.find(
                (p) => p.amountMinor === projectionTarget.amountHalala
              ))
            : undefined);
        if (!ledgerTarget) {
          throw new Order360ActionError(`الدفعة ${payload.paymentRef} غير موجودة.`, 404);
        }
        try {
          await executePaymentsAction(
            {
              action: "CONFIRM_PAYMENT",
              role: "factory_manager",
              paymentId: ledgerTarget.paymentId,
              verificationAcknowledged: true,
              notesAr: payload.noteAr?.trim() || undefined,
            },
            { salesRepId: null, actorName: perms.actorName }
          );
        } catch (err) {
          if (err instanceof PaymentsServiceError) {
            throw new Order360ActionError(err.message, err.statusCode);
          }
          throw err;
        }
        const refreshed = await getOrder360Detail({
          orderCode: order.orderCode,
          role: payload.role,
        });
        const refreshedMetrics = computeOrder360Metrics(refreshed.order!);
        return {
          order: refreshed.order!,
          messageAr: `تم تأكيد استلام الدفعة ${ledgerTarget.paymentId} عبر دفتر المالية وتحديث الرصيد المتبقي إلى ${formatSarFromHalala(refreshedMetrics.outstandingBalanceHalala)}.`,
        };
      }

      const target = order.payments.find((p) => p.paymentRef === payload.paymentRef);
      if (!target) {
        throw new Order360ActionError(`الدفعة ${payload.paymentRef} غير موجودة.`, 404);
      }
      // STRICT IDEMPOTENCY GUARD: Never confirm twice or double-deduct!
      if (target.status === "CONFIRMED") {
        throw new Order360ActionError(
          `الدفعة ${target.paymentRef} مؤكدة الاستلام مسبقاً — لا يمكن تكرار التأكيد.`,
          409
        );
      }
      if (target.status === "REJECTED" || target.status === "CANCELLED") {
        throw new Order360ActionError(
          `لا يمكن تأكيد دفعة مرفوضة أو ملغاة (${target.paymentRef}).`,
          409
        );
      }

      const beforeMetrics = computeOrder360Metrics(order);
      order = {
        ...order,
        payments: order.payments.map((p) =>
          p.paymentRef === target.paymentRef
            ? {
                ...p,
                status: "CONFIRMED",
                confirmedAt: nowIso,
                confirmedBy: perms.actorName,
                notesAr: payload.noteAr?.trim()
                  ? `${p.notesAr ? `${p.notesAr} — ` : ""}تأكيد الاستلام: ${payload.noteAr.trim()}`
                  : p.notesAr,
              }
            : p
        ),
      };
      const afterMetrics = computeOrder360Metrics(order);

      order = {
        ...order,
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "payment",
            titleAr: `تأكيد استلام الدفعة ${target.paymentRef} (${formatSarFromHalala(target.amountHalala)})`,
            descriptionAr: `تم تأكيد الاستلام الفعلي وتحديث الرصيد غير المسدد المؤكد من ${formatSarFromHalala(beforeMetrics.outstandingBalanceHalala)} إلى ${formatSarFromHalala(afterMetrics.outstandingBalanceHalala)}.`,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: target.paymentRef,
            beforeValueAr: `متبقي مؤكد: ${formatSarFromHalala(beforeMetrics.outstandingBalanceHalala)}`,
            afterValueAr: `متبقي مؤكد: ${formatSarFromHalala(afterMetrics.outstandingBalanceHalala)}`,
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      await prisma.managedOrder
        .updateMany({
          where: { orderCode: order.orderCode },
          data: {
            confirmedPaymentsHalala: afterMetrics.confirmedPaidHalala,
            pendingPaymentsHalala: afterMetrics.pendingPaymentsHalala,
            lastActivityAt: new Date(nowIso),
            lastActivityTitleAr: `تأكيد استلام دفعة ${target.paymentRef} بقيمة ${formatSarFromHalala(target.amountHalala)}`,
            lastActivityActor: perms.actorName,
          },
        })
        .catch(() => undefined);

      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: `تم تأكيد استلام الدفعة ${target.paymentRef} وتحديث الرصيد المتبقي إلى ${formatSarFromHalala(afterMetrics.outstandingBalanceHalala)}.`,
      };
    }

    case "ADD_INTERNAL_COMMENT": {
      if (!perms.canPostInternalComment) {
        throw new Order360ActionError(
          "التعليقات الداخلية مخصصة لفريق مصنع سنديان فقط وغير متاحة للموزع أو العميل.",
          403
        );
      }
      const body = payload.bodyAr.trim();
      if (body.length < 2) {
        throw new Order360ActionError("يرجى كتابة نص التعليق قبل الإرسال.", 400);
      }

      const mentions = Array.from(body.matchAll(/@[\u0600-\u06FFa-zA-Z0-9_]+/g)).map((m) => m[0]);
      const newComment: Order360InternalComment = {
        id: `CMT-${Date.now()}`,
        authorName: perms.actorName,
        authorRoleAr: perms.titleAr,
        bodyAr: body,
        mentions,
        createdAt: nowIso,
        replyToId: payload.replyToId ?? null,
      };

      order = {
        ...order,
        internalComments: [...order.internalComments, newComment],
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "comment",
            titleAr: "إضافة تعليق داخلي للفريق",
            descriptionAr:
              mentions.length > 0
                ? `تضمين إشارة إلى: ${mentions.join("، ")}`
                : "ملاحظة تنسيقية داخلية على الطلب.",
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: newComment.id,
            beforeValueAr: null,
            afterValueAr: body.slice(0, 90),
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: "تمت إضافة التعليق الداخلي بنجاح.",
      };
    }

    case "UPDATE_STOCK_ALERT": {
      if (!perms.canManageStockAlerts) {
        throw new Order360ActionError(
          "تحديث متابعة تنبيهات المخزون متاح لمدير الإنتاج أو مدير المصنع فقط.",
          403
        );
      }
      const statusLabelMap = {
        OPEN_SHORTAGE: "نقص مفتوح — قيد المتابعة",
        PO_FOLLOWUP: "طلب شراء تكميلي قيد التوريد",
        RESOLVED_RECEIVED: "تم استلام المواد ومعالجة العجز",
      } as const;

      order = {
        ...order,
        stockAlerts: order.stockAlerts.map((a) =>
          a.alertId === payload.alertId
            ? {
                ...a,
                status: payload.status,
                statusLabelAr: statusLabelMap[payload.status],
                resolutionNoteAr: payload.resolutionNoteAr?.trim() || a.resolutionNoteAr,
              }
            : a
        ),
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "stock",
            titleAr: `تحديث متابعة تنبيه المخزون ${payload.alertId}`,
            descriptionAr: `${statusLabelMap[payload.status]}${payload.resolutionNoteAr ? ` — ${payload.resolutionNoteAr}` : ""}`,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: payload.alertId,
            beforeValueAr: null,
            afterValueAr: statusLabelMap[payload.status],
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: `تم تحديث حالة تنبيه المخزون ${payload.alertId} بنجاح دون المساس باعتماد الطلب.`,
      };
    }

    case "SIMULATE_NOTIFICATION": {
      if (!perms.canSimulateNotification) {
        throw new Order360ActionError(
          "محاكاة إرسال إشعارات العميل متاحة لمنسق الطلبات أو مدير المصنع فقط.",
          403
        );
      }

      if (payload.notificationId) {
        order = {
          ...order,
          customerNotifications: order.customerNotifications.map((n) =>
            n.id === payload.notificationId
              ? { ...n, status: "SIMULATED_SENT", simulatedSentAt: nowIso }
              : n
          ),
        };
      } else {
        const created: Order360Notification = {
          id: `NTF-${Date.now()}`,
          titleAr: payload.titleAr?.trim() || `تحديث حالة الطلب ${order.orderCode}`,
          categoryAr: "إشعار تجريبي",
          channel: payload.channel ?? "WhatsApp",
          recipientAr: `${order.customer.name} (${order.customer.mobile})`,
          createdAt: nowIso,
          simulatedSentAt: nowIso,
          status: "SIMULATED_SENT",
          messageBodyAr:
            payload.messageBodyAr?.trim() ||
            `تحديث تجريبي لطلبكم رقم ${order.orderCode} من مصنع سنديان لأبواب WPC.`,
        };
        order = {
          ...order,
          customerNotifications: [created, ...order.customerNotifications],
        };
      }

      order = {
        ...order,
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "document",
            titleAr: "محاكاة إرسال إشعار للعميل (وضع تجريبي)",
            descriptionAr: "لم يتم الإرسال الفعلي عبر شبكة خارجية — توثيق محاكاة داخل المنصة.",
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: payload.notificationId ?? order.orderCode,
            beforeValueAr: "مجدول تجريبياً",
            afterValueAr: "تمت محاكاة إرساله",
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: "تمت محاكاة إرسال إشعار العميل وتحديث سجل الإشعارات (محاكاة — ليس إرسالاً فعلياً).",
      };
    }

    case "ADD_ATTACHMENT": {
      if (!perms.canManageAttachments) {
        throw new Order360ActionError("ليس لديك صلاحية إضافة مرفقات.", 403);
      }
      const newAtt: Order360Attachment = {
        id: `ATT-${Date.now()}`,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        kindAr: payload.kindAr || "مرفق مضاف محلياً",
        sizeBytes: payload.sizeBytes,
        addedAt: nowIso,
        addedBy: perms.actorName,
        lineId: payload.lineId ?? null,
        protectedApproved: false,
        hasLocalFile: true,
        noteAr: "مرفق محلي مضاف في الجلسة الحالية.",
      };
      order = {
        ...order,
        attachments: [newAtt, ...order.attachments],
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "document",
            titleAr: `إضافة مرفق جديد (${newAtt.fileName})`,
            descriptionAr: `النوع: ${newAtt.kindAr}`,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: newAtt.id,
            beforeValueAr: null,
            afterValueAr: newAtt.fileName,
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: `تمت إضافة المرفق ${newAtt.fileName} بنجاح.`,
      };
    }

    case "DELETE_ATTACHMENT": {
      if (!perms.canManageAttachments) {
        throw new Order360ActionError("ليس لديك صلاحية حذف المرفقات.", 403);
      }
      const att = order.attachments.find((a) => a.id === payload.attachmentId);
      if (!att) throw new Order360ActionError("المرفق غير موجود.", 404);
      if (att.protectedApproved) {
        throw new Order360ActionError(
          "لا يمكن حذف المرفقات المعتمدة المرتبطة بالطلب بعد الاعتماد.",
          409
        );
      }

      order = {
        ...order,
        attachments: order.attachments.filter((a) => a.id !== att.id),
        auditEvents: [
          {
            eventId: nextEventId(),
            category: "document",
            titleAr: `حذف مرفق غير معتمد (${att.fileName})`,
            descriptionAr: "إزالة مرفق إضافي غير محمي من قائمة مرفقات الطلب.",
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            occurredAt: nowIso,
            entityRef: att.id,
            beforeValueAr: att.fileName,
            afterValueAr: "محذوف",
          },
          ...order.auditEvents,
        ],
      };

      await persistOrder360Dto(order);
      const finalRes = await getOrder360Detail({ orderCode: order.orderCode, role: payload.role });
      return {
        order: finalRes.order!,
        messageAr: `تم حذف المرفق ${att.fileName}.`,
      };
    }
  }
}
