import QRCode from "qrcode";
import {
  Prisma,
  type DeliveryAuditEvent,
  type DeliveryFleetDriver,
  type DeliveryPermitRecord,
} from "@prisma/client";
import { seedDeliveryData } from "../../../prisma/seed-delivery";
import {
  ACTIVE_DRIVER_ID,
  ACTIVE_DRIVER_NAME,
  DELIVERY_ROLES,
  EXCEPTION_REASON_OPTIONS,
} from "@/domain/delivery/config";
import {
  buildDeliveryPermitQrPayload,
  evaluateDeliveryGate,
  isPermitFullyLoaded,
} from "@/domain/delivery/engine";
import {
  DELIVERY_SCHEMA_VERSION,
  type DeliveryAuditEventDto,
  type DeliveryExceptionReasonCode,
  type DeliveryFleetDriverDto,
  type DeliveryOrderGateCandidateDto,
  type DeliveryPermitDto,
  type DeliveryPermitStatus,
  type DeliveryPodPhotoMetadata,
  type DeliveryRoleKey,
  type DeliveryWorkspaceResponse,
} from "@/domain/delivery/types";
import { computePaymentsModel, formatSarMinor } from "@/domain/payments/engine";
import type { Order360AuditEvent } from "@/domain/order-detail/types";
import { getPaymentsWorkspace } from "./payments-service";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import { runLifecycleJobs } from "./lifecycle-outbox";
import { emitLiveBusinessNotification } from "./notifications-event-bridge";
import { syncDeliveryMilestoneToPortal } from "./portal-finance-orders-bridge";

export class DeliveryServiceError extends Error {
  statusCode: number;
  code?: string;
  meta?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 400,
    code?: string,
    meta?: Record<string, unknown>
  ) {
    super(message);
    this.name = "DeliveryServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type DeliveryActionPayload =
  | {
      action: "ISSUE_DELIVERY_PERMIT";
      role: DeliveryRoleKey;
      idempotencyKey?: string;
      orderCode: string;
      city?: string;
      siteAddress: string;
      recipientContactName: string;
      recipientMobile?: string | null;
      scheduledDispatchAt?: string | null;
    }
  | {
      action: "SCAN_DOOR_FOR_LOADING";
      role: DeliveryRoleKey;
      permitCode: string;
      doorCode?: string;
      scanAllRemaining?: boolean;
    }
  | {
      action: "DISPATCH_SHIPMENT";
      role: DeliveryRoleKey;
      permitCode: string;
      driverId: string;
      etaHours?: number;
      notesAr?: string | null;
    }
  | {
      action: "COMPLETE_FIELD_HANDOVER";
      role: DeliveryRoleKey;
      permitCode: string;
      handoverRecipientName: string;
      handoverRecipientMobile: string;
      handoverRecipientIdLast4?: string | null;
      handoverSignatureName: string;
      handoverConditionOk: boolean;
      handoverNotesAr?: string | null;
      podPhotoMetadata?: DeliveryPodPhotoMetadata | null;
    }
  | {
      action: "REPORT_DELIVERY_EXCEPTION";
      role: DeliveryRoleKey;
      permitCode: string;
      reasonCode: DeliveryExceptionReasonCode;
      notesAr: string;
    }
  | {
      action: "RESOLVE_DELIVERY_EXCEPTION";
      role: DeliveryRoleKey;
      permitCode: string;
      targetStatus: "LOADING" | "DISPATCHED";
      resolutionNoteAr: string;
    }
  | {
      action: "CANCEL_DELIVERY_PERMIT";
      role: DeliveryRoleKey;
      permitCode: string;
      reasonAr: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: DeliveryRoleKey;
    };

let activeDeliverySeedPromise: Promise<void> | null = null;

async function ensureDeliverySeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeDeliverySeedPromise) {
    await activeDeliverySeedPromise;
    return;
  }
  const count = await prisma.deliveryFleetDriver.count();
  if (count > 0) return;

  activeDeliverySeedPromise = seedDeliveryData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeDeliverySeedPromise = null;
    });
  await activeDeliverySeedPromise;
}

function makeCode(prefix: string): string {
  const ts = Date.now().toString().slice(-6);
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${ts}-${rand}`;
}

const qrCache = new Map<string, string>();

async function generateDeliveryQrSvg(payload: string): Promise<string> {
  const hit = qrCache.get(payload);
  if (hit) return hit;
  const svg = await QRCode.toString(payload, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#000000", light: "#FFFFFF" },
  });
  const responsive = svg.replace(
    "<svg ",
    `<svg width="100%" height="100%" role="img" aria-label="QR ${payload}" `
  );
  if (qrCache.size > 200) qrCache.clear();
  qrCache.set(payload, responsive);
  return responsive;
}

function mapDriverRow(r: DeliveryFleetDriver): DeliveryFleetDriverDto {
  return {
    driverId: r.driverId,
    fullName: r.fullName,
    mobile: r.mobile,
    vehiclePlate: r.vehiclePlate,
    vehicleModelAr: r.vehicleModelAr,
    capacityDoors: r.capacityDoors,
    regionAr: r.regionAr,
    isActive: r.isActive,
  };
}

function mapPermitRow(r: DeliveryPermitRecord): DeliveryPermitDto {
  return {
    permitCode: r.permitCode,
    orderCode: r.orderCode,
    customerName: r.customerName,
    distributorName: r.distributorName,
    billingPartyName: r.billingPartyName,
    city: r.city,
    siteAddress: r.siteAddress,
    recipientContactName: r.recipientContactName,
    recipientMobile: r.recipientMobile,
    status: r.status as DeliveryPermitStatus,
    totalDoors: r.totalDoors,
    doorCodes: Array.isArray(r.doorCodesJson)
      ? (r.doorCodesJson as string[])
      : [],
    scannedDoorCodes: Array.isArray(r.scannedDoorCodesJson)
      ? (r.scannedDoorCodesJson as string[])
      : [],
    approvedTotalHalala: r.approvedTotalHalala,
    confirmedPaidHalalaSnapshot: r.confirmedPaidHalalaSnapshot,
    unpaidBalanceHalalaSnapshot: r.unpaidBalanceHalalaSnapshot,
    issuedBy: r.issuedBy,
    issuedByRole: r.issuedByRole,
    issuedAt: r.issuedAt.toISOString(),
    shipmentCode: r.shipmentCode,
    driverId: r.driverId,
    driverName: r.driverName,
    vehiclePlate: r.vehiclePlate,
    scheduledDispatchAt: r.scheduledDispatchAt
      ? r.scheduledDispatchAt.toISOString()
      : null,
    dispatchedBy: r.dispatchedBy,
    dispatchedAt: r.dispatchedAt ? r.dispatchedAt.toISOString() : null,
    etaAt: r.etaAt ? r.etaAt.toISOString() : null,
    deliveredAt: r.deliveredAt ? r.deliveredAt.toISOString() : null,
    handoverRecipientName: r.handoverRecipientName,
    handoverRecipientIdLast4: r.handoverRecipientIdLast4,
    handoverRecipientMobile: r.handoverRecipientMobile,
    handoverSignatureName: r.handoverSignatureName,
    handoverConditionOk: r.handoverConditionOk,
    handoverNotesAr: r.handoverNotesAr,
    podPhotoMetadata:
      r.podPhotoMetadataJson && typeof r.podPhotoMetadataJson === "object"
        ? (r.podPhotoMetadataJson as unknown as DeliveryPodPhotoMetadata)
        : null,
    warrantyActivatedAt: r.warrantyActivatedAt
      ? r.warrantyActivatedAt.toISOString()
      : null,
    exceptionReasonCode:
      (r.exceptionReasonCode as DeliveryExceptionReasonCode | null) ?? null,
    exceptionNotesAr: r.exceptionNotesAr,
    exceptionReportedAt: r.exceptionReportedAt
      ? r.exceptionReportedAt.toISOString()
      : null,
    source: r.source as DeliveryPermitDto["source"],
  };
}

function mapAuditRow(r: DeliveryAuditEvent): DeliveryAuditEventDto {
  return {
    eventId: r.eventId,
    eventType: r.eventType,
    permitCode: r.permitCode,
    orderCode: r.orderCode,
    doorCode: r.doorCode,
    actorId: r.actorId,
    actorName: r.actorName,
    actorRole: r.actorRole,
    previousState: r.previousState,
    nextState: r.nextState,
    reasonAr: r.reasonAr,
    detailsJson:
      r.detailsJson && typeof r.detailsJson === "object"
        ? (r.detailsJson as Record<string, unknown>)
        : null,
    occurredAt: r.occurredAt.toISOString(),
  };
}

/**
 * Builds the live unified Delivery Gate Candidates by reading LIVE from:
 * - Screen 15 (`/payments`): exact confirmed paid, pending, unpaid balance & payment policy
 * - Screen 10 (`/production-board`): live door units, `locationKind === "ready"`, `qualityStatus === "PASSED"`, `delivered`
 * - Existing DeliveryPermitRecords (so seeded dispatch/handover showcase orders also appear cleanly)
 */
async function buildLiveOrderGateCandidates(): Promise<{
  candidates: DeliveryOrderGateCandidateDto[];
  permits: DeliveryPermitDto[];
}> {
  const [paymentsWs, boardDoors, permitRows] = await Promise.all([
    getPaymentsWorkspace("factory_manager"),
    prisma.productionBoardDoor.findMany({ orderBy: { doorCode: "asc" } }),
    prisma.deliveryPermitRecord.findMany({ orderBy: { issuedAt: "desc" } }),
  ]);

  const payModel = computePaymentsModel({
    orders: paymentsWs.orders,
    billingParties: paymentsWs.billingParties,
    payments: paymentsWs.payments,
    allocations: paymentsWs.allocations,
    adjustments: paymentsWs.adjustments,
    reminders: paymentsWs.reminders,
    config: paymentsWs.config,
    nowMs: Date.now(),
  });

  // Group ProductionBoardDoor rows by orderCode
  const boardDoorsByOrder = new Map<string, typeof boardDoors>();
  for (const d of boardDoors) {
    const list = boardDoorsByOrder.get(d.orderCode) ?? [];
    list.push(d);
    boardDoorsByOrder.set(d.orderCode, list);
  }

  const permits = await Promise.all(
    permitRows.map(async (r) => {
      const dto = mapPermitRow(r);
      const qrSvg = await generateDeliveryQrSvg(
        buildDeliveryPermitQrPayload(dto.permitCode, dto.orderCode)
      );
      return { ...dto, qrSvg };
    })
  );

  const candidates: DeliveryOrderGateCandidateDto[] = [];
  const seenOrders = new Set<string>();

  // 1. All live orders from Screen 15 (ORD-2026-0042, 0058, 0059, 0061, 0063, 0065, 0046, plus any ORDER_LIVE!)
  for (const ofin of payModel.orderFinancials) {
    const ord = ofin.order;
    seenOrders.add(ord.orderCode);
    const liveDoors = boardDoorsByOrder.get(ord.orderCode) ?? [];

    // Use real ProductionBoardDoor codes if present, else deterministic door serials for non-board orders
    const doorCodes =
      liveDoors.length > 0
        ? liveDoors.map((d) => d.doorCode)
        : Array.from(
            { length: Math.max(0, ord.totalDoors) },
            (_, idx) =>
              `DR-${ord.orderCode.slice(-4)}${String(idx + 1).padStart(2, "0")}`
          );

    const deliveredDoorsCount =
      liveDoors.length > 0
        ? liveDoors.filter((d) => d.delivered).length
        : ord.orderStatus === "DELIVERED"
          ? ord.totalDoors
          : 0;

    // For ORD-2026-0042, both Screen 10 and Screen 15 reflect 7/12 ready; combine safely
    const readyDoors =
      liveDoors.length > 0 && liveDoors.length === ord.totalDoors
        ? liveDoors.filter(
            (d) =>
              (d.locationKind === "ready" ||
                d.locationKind === "delivered" ||
                d.delivered) &&
              d.qualityStatus === "PASSED"
          ).length
        : ord.readyDoors;

    const allDoorsReady =
      ord.totalDoors > 0 && readyDoors >= ord.totalDoors && ord.allDoorsReady;
    const allQcPassed =
      liveDoors.length > 0 && liveDoors.length === ord.totalDoors
        ? liveDoors.every((d) => d.qualityStatus === "PASSED")
        : ord.allQcPassed;

    candidates.push({
      orderCode: ord.orderCode,
      customerName: ord.customerName,
      distributorName: ord.distributorName,
      billingPartyName: ofin.billingParty?.displayName ?? ord.customerName,
      city: ofin.billingParty?.city ?? "الرياض",
      siteAddress: `${ofin.billingParty?.city ?? "الرياض"} — موقع مشروع ${ord.customerName}`,
      recipientMobile: ofin.billingParty?.mobile ?? null,
      orderStatus: ord.orderStatus,
      totalDoors: ord.totalDoors,
      readyDoors,
      deliveredDoorsCount,
      allDoorsReady,
      allQcPassed,
      hasOperationalHold: ord.hasOperationalHold,
      operationalHoldReasonAr: ord.operationalHoldReasonAr,
      doorCodes,
      approvedTotalMinor: ofin.approvedTotalMinor,
      netConfirmedPaidMinor: ofin.netConfirmedPaidMinor,
      pendingPaymentsMinor: ofin.pendingPaymentsMinor,
      unpaidBalanceMinor: ofin.unpaidBalanceMinor,
      requireFullPaymentBeforeDelivery:
        paymentsWs.config.requireFullPaymentBeforeDelivery,
      readyCompletedAt: ord.readyCompletedAt,
    });
  }

  // 2. Include delivery-showcase permits (ORD-2026-0068, 0069, 0070) if not already in FinanceOrderAccount
  for (const permit of permits) {
    if (seenOrders.has(permit.orderCode)) continue;
    seenOrders.add(permit.orderCode);
    const liveDoors = boardDoorsByOrder.get(permit.orderCode) ?? [];
    const deliveredCount =
      liveDoors.length > 0
        ? liveDoors.filter((d) => d.delivered).length
        : permit.status === "DELIVERED"
          ? permit.totalDoors
          : 0;
    candidates.push({
      orderCode: permit.orderCode,
      customerName: permit.customerName,
      distributorName: permit.distributorName,
      billingPartyName: permit.billingPartyName,
      city: permit.city,
      siteAddress: permit.siteAddress,
      recipientMobile: permit.recipientMobile,
      orderStatus: permit.status === "DELIVERED" ? "DELIVERED" : "READY",
      totalDoors: permit.totalDoors,
      readyDoors: permit.totalDoors,
      deliveredDoorsCount: deliveredCount,
      allDoorsReady: true,
      allQcPassed: true,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      doorCodes: permit.doorCodes,
      approvedTotalMinor: permit.approvedTotalHalala,
      netConfirmedPaidMinor: permit.confirmedPaidHalalaSnapshot,
      pendingPaymentsMinor: 0,
      unpaidBalanceMinor: permit.unpaidBalanceHalalaSnapshot,
      requireFullPaymentBeforeDelivery: true,
      readyCompletedAt: permit.issuedAt,
    });
  }

  return { candidates, permits };
}

export interface DeliveryActorScope {
  driverId?: string | null;
  actorName?: string | null;
}

export async function getDeliveryWorkspace(
  role: DeliveryRoleKey,
  actorScope?: DeliveryActorScope
): Promise<DeliveryWorkspaceResponse> {
  await ensureDeliverySeeded();
  const perms = DELIVERY_ROLES[role] ?? DELIVERY_ROLES.delivery_coordinator;
  const effectiveDriverId = actorScope?.driverId?.trim() || ACTIVE_DRIVER_ID;
  const effectiveDriverName = actorScope?.actorName?.trim() || ACTIVE_DRIVER_NAME;
  const generatedAt = new Date().toISOString();

  // STRICT SERVER-SIDE EXTERNAL ROLE ISOLATION
  if (!perms.isInternalRole) {
    return {
      schemaVersion: DELIVERY_SCHEMA_VERSION,
      generatedAt,
      role: perms.key,
      actorName: perms.actorName,
      actorTitleAr: perms.titleAr,
      scopedDriverId: null,
      scopedDriverName: null,
      restrictedExternalRole: true,
      restrictedMessageAr:
        "مركز أذون التسليم والشحن مخصص لفريق التشغيل واللوجستيات وإدارة المصنع فقط — يمكنك تتبع حالة شحنتك عبر صفحة التتبع العامة (/track).",
      drivers: [],
      candidates: [],
      permits: [],
      auditEvents: [],
    };
  }

  const [{ candidates, permits }, driverRows, auditRows] = await Promise.all([
    buildLiveOrderGateCandidates(),
    prisma.deliveryFleetDriver.findMany({ orderBy: { driverId: "asc" } }),
    prisma.deliveryAuditEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: 100,
    }),
  ]);

  let scopedCandidates = candidates;
  let scopedPermits = permits;
  let scopedAudits = auditRows.map(mapAuditRow);

  // STRICT SERVER-SIDE DRIVER SCOPE ISOLATION
  if (perms.isDriverScoped) {
    scopedPermits = permits.filter((p) => p.driverId === effectiveDriverId);
    const driverOrderCodes = new Set(scopedPermits.map((p) => p.orderCode));
    scopedCandidates = candidates.filter((c) => driverOrderCodes.has(c.orderCode));
    scopedAudits = scopedAudits.filter((e) => driverOrderCodes.has(e.orderCode));
  }

  return {
    schemaVersion: DELIVERY_SCHEMA_VERSION,
    generatedAt,
    role: perms.key,
    actorName: actorScope?.actorName?.trim() || perms.actorName,
    actorTitleAr: perms.titleAr,
    scopedDriverId: perms.isDriverScoped ? effectiveDriverId : null,
    scopedDriverName: perms.isDriverScoped ? effectiveDriverName : null,
    restrictedExternalRole: false,
    restrictedMessageAr: null,
    drivers: driverRows.map(mapDriverRow),
    candidates: scopedCandidates,
    permits: scopedPermits,
    auditEvents: scopedAudits,
  };
}

export async function executeDeliveryAction(
  payload: DeliveryActionPayload,
  actorScope?: DeliveryActorScope
): Promise<{
  workspace: DeliveryWorkspaceResponse;
  messageAr: string;
  meta?: Record<string, unknown>;
}> {
  await ensureDeliverySeeded();
  const perms = DELIVERY_ROLES[payload.role];
  const effectiveDriverId = actorScope?.driverId?.trim() || ACTIVE_DRIVER_ID;
  if (!perms) {
    throw new DeliveryServiceError("دور المستخدم غير معروف.", 400);
  }
  if (!perms.isInternalRole) {
    throw new DeliveryServiceError(
      "الأدوار الخارجية لا تملك صلاحية تنفيذ إجراءات التسليم والشحن.",
      403,
      "FORBIDDEN_EXTERNAL"
    );
  }

  switch (payload.action) {
    // -------------------------------------------------------------------------
    // 1. ISSUE DELIVERY PERMIT — STRICT DUAL-GATE ENFORCEMENT (Zero Bypass!)
    // -------------------------------------------------------------------------
    case "ISSUE_DELIVERY_PERMIT": {
      if (!perms.canIssuePermit) {
        throw new DeliveryServiceError(
          "صلاحية إصدار أذون التسليم محصورة بمسؤول التسليم والشحن أو مدير المصنع فقط.",
          403,
          "FORBIDDEN_ISSUE_PERMIT"
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const replay = await prisma.deliveryPermitRecord.findUnique({
          where: { idempotencyKey: payload.idempotencyKey.trim() },
        });
        if (replay) {
          const workspace = await getDeliveryWorkspace(payload.role);
          return {
            workspace,
            messageAr: `تم استرجاع إذن التسليم ${replay.permitCode} الصادر مسبقاً (حماية منع التكرار).`,
            meta: { permitCode: replay.permitCode, idempotentReplay: true },
          };
        }
      }

      const orderCode = payload.orderCode.trim();
      const { candidates, permits } = await buildLiveOrderGateCandidates();
      const candidate = candidates.find((c) => c.orderCode === orderCode);
      if (!candidate) {
        throw new DeliveryServiceError(`الطلب ${orderCode} غير موجود.`, 404);
      }

      const existingActive = permits.find(
        (p) => p.orderCode === orderCode && p.status !== "CANCELLED"
      );
      if (existingActive) {
        throw new DeliveryServiceError(
          `تم إصدار إذن تسليم فعّال لهذا الطلب مسبقاً (${existingActive.permitCode}).`,
          409,
          "PERMIT_ALREADY_EXISTS"
        );
      }

      // LIVE DUAL-GATE CHECK!
      const gate = evaluateDeliveryGate(candidate, null);
      if (!gate.canIssuePermitNow) {
        throw new DeliveryServiceError(
          `لا يمكن إصدار إذن التسليم للطلب ${orderCode}: ${gate.blockingReasonsAr.join(" ")}`,
          409,
          "DUAL_GATE_BLOCKED",
          { blockingReasonsAr: gate.blockingReasonsAr, gateState: gate.gateState }
        );
      }

      if (!payload.siteAddress?.trim() || !payload.recipientContactName?.trim()) {
        throw new DeliveryServiceError(
          "يجب إدخال عنوان الموقع واسم جهة الاستلام المخولة قبل إصدار إذن التسليم.",
          400
        );
      }

      const permitCode = makeCode("DP-2026");
      const now = new Date();
      const scheduledAt =
        payload.scheduledDispatchAt &&
        !Number.isNaN(Date.parse(payload.scheduledDispatchAt))
          ? new Date(payload.scheduledDispatchAt)
          : new Date(now.getTime() + 4 * 3_600_000);

      // P1: previously CANCELLED permits are preserved as history; a PostgreSQL partial
      // unique index guarantees at most ONE active permit per order (even under races).
      try {
        await prisma.$transaction(async (tx) => {
          await tx.deliveryPermitRecord.create({
            data: {
              permitCode,
              idempotencyKey: payload.idempotencyKey?.trim() || null,
              orderCode,
              customerName: candidate.customerName,
              distributorName: candidate.distributorName,
              billingPartyName: candidate.billingPartyName,
              city: payload.city?.trim() || candidate.city,
              siteAddress: payload.siteAddress.trim(),
              recipientContactName: payload.recipientContactName.trim(),
              recipientMobile:
                payload.recipientMobile?.trim() || candidate.recipientMobile,
              status: "PERMIT_ISSUED",
              totalDoors: candidate.totalDoors,
              doorCodesJson:
                candidate.doorCodes as unknown as Prisma.InputJsonValue,
              scannedDoorCodesJson: [] as unknown as Prisma.InputJsonValue,
              approvedTotalHalala: candidate.approvedTotalMinor,
              confirmedPaidHalalaSnapshot: candidate.netConfirmedPaidMinor,
              unpaidBalanceHalalaSnapshot: candidate.unpaidBalanceMinor,
              issuedBy: perms.actorName,
              issuedByRole: perms.titleAr,
              issuedAt: now,
              scheduledDispatchAt: scheduledAt,
              podPhotoMetadataJson: Prisma.JsonNull,
              source: "LIVE",
            },
          });

          await tx.deliveryAuditEvent.create({
            data: {
              eventId: makeCode("DAUD"),
              eventType: "PERMIT_ISSUED",
              permitCode,
              orderCode,
              doorCode: null,
              actorId: perms.actorId,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              previousState: "ELIGIBLE",
              nextState: "PERMIT_ISSUED",
              reasonAr: `إصدار إذن التسليم ${permitCode} للطلب ${orderCode} (${candidate.totalDoors} أبواب) بعد استيفاء بوابة الجاهزية والجودة والسداد الكامل (0.00 ر.س متبقٍ).`,
              source: "LIVE",
            },
          });
        });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          throw new DeliveryServiceError(
            `تم إصدار إذن تسليم فعّال لهذا الطلب للتو من مستخدم آخر (${orderCode}).`,
            409,
            "PERMIT_ALREADY_EXISTS"
          );
        }
        throw err;
      }

      await prisma.factoryActivityLog
        .create({
          data: {
            eventType: "DELIVERY_PERMIT_ISSUED",
            titleAr: `إصدار إذن التسليم ${permitCode} للطلب ${orderCode}`,
            descriptionAr: `تم التحقق من الجاهزية 100% وسداد ${formatSarMinor(candidate.netConfirmedPaidMinor)} وإصدار الإذن للمستلم ${payload.recipientContactName.trim()}.`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            orderCode,
          },
        })
        .catch(() => undefined);

      await runLifecycleJobs([{ kind: "WF_DELIVERY_EVENT", payload: {
        orderCode,
        permitCode,
        eventKind: "PERMIT_ISSUED",
        actorName: perms.actorName,
        actorRoleLabelAr: perms.titleAr,
        recipientName: payload.recipientContactName.trim(),
      } }]);

      const workspace = await getDeliveryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم إصدار إذن التسليم ${permitCode} للطلب ${orderCode} بنجاح — انتقل لتبويب «التحميل وجدولة الشحن» لمسح الأبواب وإسناد الشاحنة.`,
        meta: { permitCode, orderCode },
      };
    }

    // -------------------------------------------------------------------------
    // 2. QR DOOR LOADING VERIFICATION (Warehouse / Delivery Coordinator)
    // -------------------------------------------------------------------------
    case "SCAN_DOOR_FOR_LOADING": {
      if (!perms.canScanLoading) {
        throw new DeliveryServiceError(
          "مسح وتحقق تحميل الأبواب محصور بمسؤول المستودع أو مسؤول التسليم أو مدير المصنع.",
          403
        );
      }

      const permit = await prisma.deliveryPermitRecord.findUnique({
        where: { permitCode: payload.permitCode },
      });
      if (!permit) {
        throw new DeliveryServiceError("إذن التسليم غير موجود.", 404);
      }
      if (permit.status !== "PERMIT_ISSUED" && permit.status !== "LOADING") {
        throw new DeliveryServiceError(
          "يمكن مسح التحميل فقط للأذون في حالة «إذن صادر» أو «قيد التحميل».",
          409
        );
      }

      const doorCodes = Array.isArray(permit.doorCodesJson)
        ? (permit.doorCodesJson as string[])
        : [];
      const scannedSet = new Set<string>(
        Array.isArray(permit.scannedDoorCodesJson)
          ? (permit.scannedDoorCodesJson as string[])
          : []
      );

      let scannedLabel = "";
      if (payload.scanAllRemaining) {
        for (const c of doorCodes) scannedSet.add(c);
        scannedLabel = `تأكيد تحميل جميع الوحدات المتبقية (${doorCodes.length}/${doorCodes.length})`;
      } else {
        const rawCode = (payload.doorCode ?? "").trim().toUpperCase();
        // Support scanning raw QR payload `SINDEAN:DOOR:DR-000683` OR direct `DR-000683`
        const cleanDoorCode = rawCode.startsWith("SINDEAN:DOOR:")
          ? rawCode.replace("SINDEAN:DOOR:", "")
          : rawCode;

        if (!doorCodes.includes(cleanDoorCode)) {
          throw new DeliveryServiceError(
            `الباب (${cleanDoorCode || "غير معرف"}) لا ينتمي إلى بوليصة إذن التسليم ${permit.permitCode} (${permit.orderCode}).`,
            400,
            "WRONG_DOOR_FOR_PERMIT"
          );
        }
        if (scannedSet.has(cleanDoorCode)) {
          throw new DeliveryServiceError(
            `تم مسح وتحميل الباب ${cleanDoorCode} مسبقاً في هذه الشحنة.`,
            409,
            "DOOR_ALREADY_SCANNED"
          );
        }
        scannedSet.add(cleanDoorCode);
        scannedLabel = `مسح QR للباب ${cleanDoorCode} (${scannedSet.size}/${doorCodes.length})`;
      }

      const nextScanned = Array.from(scannedSet);
      await prisma.$transaction(async (tx) => {
        await tx.deliveryPermitRecord.update({
          where: { permitCode: permit.permitCode },
          data: {
            status: "LOADING",
            scannedDoorCodesJson: nextScanned as unknown as Prisma.InputJsonValue,
          },
        });
        await tx.deliveryAuditEvent.create({
          data: {
            eventId: makeCode("DAUD"),
            eventType: "LOADING_DOOR_SCANNED",
            permitCode: permit.permitCode,
            orderCode: permit.orderCode,
            doorCode: payload.scanAllRemaining ? null : (payload.doorCode ?? null),
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: permit.status,
            nextState: "LOADING",
            reasonAr: scannedLabel,
            source: "LIVE",
          },
        });
      });

      const workspace = await getDeliveryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم التحقق: ${scannedLabel}.`,
      };
    }

    // -------------------------------------------------------------------------
    // 3. DISPATCH SHIPMENT — REQUIRES 100% DOORS SCANNED + VALID DRIVER
    // -------------------------------------------------------------------------
    case "DISPATCH_SHIPMENT": {
      if (!perms.canDispatchTruck) {
        throw new DeliveryServiceError(
          "صلاحية جدولة وإطلاق الشحنات محصورة بمسؤول التسليم أو مدير المصنع فقط.",
          403
        );
      }

      const permit = await prisma.deliveryPermitRecord.findUnique({
        where: { permitCode: payload.permitCode },
      });
      if (!permit) {
        throw new DeliveryServiceError("إذن التسليم غير موجود.", 404);
      }
      if (permit.status !== "PERMIT_ISSUED" && permit.status !== "LOADING") {
        throw new DeliveryServiceError(
          "لا يمكن إطلاق الشحنة إلا من حالة «إذن صادر» أو «قيد التحميل».",
          409
        );
      }

      const dto = mapPermitRow(permit);
      if (!isPermitFullyLoaded(dto)) {
        throw new DeliveryServiceError(
          `لا يمكن إطلاق الشاحنة قبل مسح جميع الأبواب (${dto.scannedDoorCodes.length} من ${dto.doorCodes.length} باباً محمّلاً فقط).`,
          409,
          "INCOMPLETE_LOADING_MANIFEST"
        );
      }

      const driver = await prisma.deliveryFleetDriver.findUnique({
        where: { driverId: payload.driverId },
      });
      if (!driver || !driver.isActive) {
        throw new DeliveryServiceError("السائق المختار غير موجود أو غير نشط.", 400);
      }

      const now = new Date();
      const etaHours = Math.max(1, Math.min(72, payload.etaHours ?? 4));
      const etaAt = new Date(now.getTime() + etaHours * 3_600_000);
      const shipmentCode = makeCode("SHP-2026");

      await prisma.$transaction(async (tx) => {
        await tx.deliveryPermitRecord.update({
          where: { permitCode: permit.permitCode },
          data: {
            status: "DISPATCHED",
            shipmentCode,
            driverId: driver.driverId,
            driverName: driver.fullName,
            vehiclePlate: driver.vehiclePlate,
            dispatchedBy: perms.actorName,
            dispatchedAt: now,
            etaAt,
          },
        });
        await tx.deliveryAuditEvent.create({
          data: {
            eventId: makeCode("DAUD"),
            eventType: "SHIPMENT_DISPATCHED",
            permitCode: permit.permitCode,
            orderCode: permit.orderCode,
            doorCode: null,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: permit.status,
            nextState: "DISPATCHED",
            reasonAr: `انطلاق الشحنة ${shipmentCode} بجميع الأبواب (${dto.totalDoors}/${dto.totalDoors}) مع السائق ${driver.fullName} (${driver.vehiclePlate}).${payload.notesAr ? ` ملاحظة: ${payload.notesAr.trim()}` : ""}`,
            source: "LIVE",
          },
        });
      });

      await runLifecycleJobs([{ kind: "WF_DELIVERY_EVENT", payload: {
        orderCode: permit.orderCode,
        permitCode: permit.permitCode,
        eventKind: "SHIPMENT_DISPATCHED",
        actorName: perms.actorName,
        actorRoleLabelAr: perms.titleAr,
      } }]);
      await syncDeliveryMilestoneToPortal({
        orderCode: permit.orderCode,
        phase: "DISPATCHED",
        etaAt,
      });

      const workspace = await getDeliveryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم إطلاق الشحنة ${shipmentCode} بنجاح مع السائق ${driver.fullName} — الشحنة الآن في تبويب «في الطريق والتسليم الميداني».`,
        meta: { shipmentCode },
      };
    }

    // -------------------------------------------------------------------------
    // 4. COMPLETE FIELD HANDOVER — FLIPS ProductionBoardDoor.delivered = true!
    // -------------------------------------------------------------------------
    case "COMPLETE_FIELD_HANDOVER": {
      if (!perms.canCompleteHandover) {
        throw new DeliveryServiceError(
          "توثيق التسليم الميداني محصور بسائق الشحنة أو مسؤول التسليم أو مدير المصنع.",
          403
        );
      }

      const permit = await prisma.deliveryPermitRecord.findUnique({
        where: { permitCode: payload.permitCode },
      });
      if (!permit) {
        throw new DeliveryServiceError("إذن التسليم غير موجود.", 404);
      }
      if (perms.isDriverScoped && permit.driverId !== effectiveDriverId) {
        throw new DeliveryServiceError(
          "لا يمكنك توثيق تسليم شحنة غير مسندة إليك.",
          403,
          "OUT_OF_DRIVER_SCOPE"
        );
      }
      if (permit.status === "DELIVERED") {
        throw new DeliveryServiceError(
          "تم توثيق التسليم الميداني لهذه الشحنة مسبقاً.",
          409,
          "ALREADY_DELIVERED"
        );
      }
      if (permit.status !== "DISPATCHED") {
        throw new DeliveryServiceError(
          "التسليم الميداني متاح فقط للشحنات في حالة «في الطريق».",
          409
        );
      }

      if (
        !payload.handoverRecipientName?.trim() ||
        !payload.handoverRecipientMobile?.trim() ||
        !payload.handoverSignatureName?.trim()
      ) {
        throw new DeliveryServiceError(
          "اسم المستلم الفعلي، ورقم جواله، وتوقيع الاستلام الرقمي حقول إلزامية لإغلاق التسليم الميداني.",
          400
        );
      }

      const doorCodes = Array.isArray(permit.doorCodesJson)
        ? (permit.doorCodesJson as string[])
        : [];
      const now = new Date();

      await prisma.$transaction(async (tx) => {
        // 1. Update DeliveryPermitRecord -> DELIVERED + Warranty Activated
        await tx.deliveryPermitRecord.update({
          where: { permitCode: permit.permitCode },
          data: {
            status: "DELIVERED",
            deliveredAt: now,
            handoverRecipientName: payload.handoverRecipientName.trim(),
            handoverRecipientMobile: payload.handoverRecipientMobile.trim(),
            handoverRecipientIdLast4:
              payload.handoverRecipientIdLast4?.trim().slice(-4) || null,
            handoverSignatureName: payload.handoverSignatureName.trim(),
            handoverConditionOk: payload.handoverConditionOk,
            handoverNotesAr: payload.handoverNotesAr?.trim() || null,
            podPhotoMetadataJson:
              payload.podPhotoMetadata && payload.podPhotoMetadata.hasFile
                ? (payload.podPhotoMetadata as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            warrantyActivatedAt: now,
          },
        });

        // 2. LIVE CROSS-SCREEN SYNC: Move delivered units strictly out of `ready` into `delivered`!
        if (doorCodes.length > 0) {
          await tx.productionBoardDoor.updateMany({
            where: { doorCode: { in: doorCodes } },
            data: {
              delivered: true,
              locationKind: "delivered",
              locationStation: null,
              version: { increment: 1 },
            },
          });
        }

        // 3. LIVE CROSS-SCREEN SYNC: Mark FinanceOrderAccount as DELIVERED
        await tx.financeOrderAccount.updateMany({
          where: { orderCode: permit.orderCode },
          data: { orderStatus: "DELIVERED" },
        });

        // 4. LIVE CROSS-SCREEN SYNC: Mark ManagedOrder (Screen 05) as DELIVERED
        await tx.managedOrder.updateMany({
          where: { orderCode: permit.orderCode },
          data: {
            status: "DELIVERED",
            deliveredAt: now,
            lastActivityAt: now,
            lastActivityTitleAr: `اكتمال التسليم الميداني (${permit.permitCode})`,
            lastActivityActor: perms.actorName,
          },
        });

        // 5. Audit Event
        await tx.deliveryAuditEvent.create({
          data: {
            eventId: makeCode("DAUD"),
            eventType: "HANDOVER_COMPLETED",
            permitCode: permit.permitCode,
            orderCode: permit.orderCode,
            doorCode: null,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: "DISPATCHED",
            nextState: "DELIVERED",
            reasonAr: `تم التسليم الميداني للطلب ${permit.orderCode} (${doorCodes.length} أبواب) للمستلم ${payload.handoverRecipientName.trim()} بتوقيع (${payload.handoverSignatureName.trim()}) وإخراج الأبواب من لوحة الإنتاج النشطة وتفعيل الضمان.`,
            source: "LIVE",
          },
        });
      });

      // Soft cross-screen sync to Screen 06 OrderDetailRecord + Screen 02 Activity Log
      const detail = await prisma.orderDetailRecord.findUnique({
        where: { orderCode: permit.orderCode },
      });
      if (detail) {
        const prevAudit = Array.isArray(detail.auditEventsJson)
          ? (detail.auditEventsJson as unknown as Order360AuditEvent[])
          : [];
        const newAud: Order360AuditEvent = {
          eventId: makeCode("AUD-DEL"),
          category: "status",
          titleAr: `اكتمال التسليم الميداني (${permit.permitCode})`,
          descriptionAr: `استلم ${payload.handoverRecipientName.trim()} جميع الأبواب (${doorCodes.length}) وتم تفعيل الضمان المصنعي.`,
          actorName: perms.actorName,
          actorRoleAr: perms.titleAr,
          occurredAt: now.toISOString(),
          entityRef: permit.permitCode,
          beforeValueAr: "READY",
          afterValueAr: "DELIVERED",
        };
        await prisma.orderDetailRecord
          .update({
            where: { orderCode: permit.orderCode },
            data: {
              status: "DELIVERED",
              deliveredAt: now,
              auditEventsJson: [newAud, ...prevAudit.slice(0, 40)] as unknown as Prisma.InputJsonValue,
            },
          })
          .catch(() => undefined);
      }

      await prisma.factoryActivityLog
        .create({
          data: {
            eventType: "ORDER_DELIVERED",
            titleAr: `اكتمال التسليم الميداني للطلب ${permit.orderCode} (${permit.permitCode})`,
            descriptionAr: `وقّع المستلم ${payload.handoverRecipientName.trim()} على استلام ${doorCodes.length} أبواب، وتم إخراج الوحدات من لوحة الإنتاج وتفعيل شهادة الضمان.`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            orderCode: permit.orderCode,
          },
        })
        .catch(() => undefined);

      await runLifecycleJobs([{ kind: "WF_DELIVERY_EVENT", payload: {
        orderCode: permit.orderCode,
        permitCode: permit.permitCode,
        eventKind: "HANDOVER_COMPLETED",
        actorName: perms.actorName,
        actorRoleLabelAr: perms.titleAr,
        recipientName: payload.handoverRecipientName.trim(),
      } }]);
      await syncDeliveryMilestoneToPortal({
        orderCode: permit.orderCode,
        phase: "DELIVERED",
        deliveredAt: now,
      });
      await emitLiveBusinessNotification({
        dedupeSlug: `del_pod_${permit.permitCode}`,
        eventType: "order.delivered",
        entityType: "ORDER",
        entityId: permit.orderCode,
        orderCode: permit.orderCode,
        category: "delivery",
        severity: "normal",
        titleAr: `اكتمال التسليم الميداني للطلب ${permit.orderCode} (${permit.permitCode})`,
        messageAr: `تم توثيق استلام ${doorCodes.length} أبواب بتوقيع ${payload.handoverRecipientName.trim()} وتفعيل شهادة الضمان.`,
        sourceLabelAr: "إذن التسليم والشحن (16)",
        actionType: "OPEN_DELIVERY",
        actionLabelAr: "عرض سجل التسليم (16)",
        actionTarget: `/delivery?orderId=${encodeURIComponent(permit.orderCode)}`,
        requiresAction: false,
        actorId: perms.actorId,
        actorName: perms.actorName,
        actorRole: perms.titleAr,
        recipients: [
          { recipientUserId: "USR-FM-001", recipientRole: "factory_manager" },
          { recipientUserId: "USR-CO-001", recipientRole: "coordinator" },
        ],
      });

      const workspace = await getDeliveryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم توثيق التسليم الميداني للطلب ${permit.orderCode} بنجاح، وتحديث ${doorCodes.length} أبواب إلى «تم التسليم» وإخراجها تلقائياً من لوحة الإنتاج النشطة.`,
        meta: { deliveredDoorsCount: doorCodes.length },
      };
    }

    // -------------------------------------------------------------------------
    // 5. REPORT FIELD EXCEPTION (Site not ready / Damage / Absent recipient)
    // -------------------------------------------------------------------------
    case "REPORT_DELIVERY_EXCEPTION": {
      if (!perms.canReportException) {
        throw new DeliveryServiceError("لا تملك صلاحية الإبلاغ عن عوائق التوصيل.", 403);
      }
      const permit = await prisma.deliveryPermitRecord.findUnique({
        where: { permitCode: payload.permitCode },
      });
      if (!permit) {
        throw new DeliveryServiceError("إذن التسليم غير موجود.", 404);
      }
      if (perms.isDriverScoped && permit.driverId !== effectiveDriverId) {
        throw new DeliveryServiceError("الشحنة خارج نطاق السائق.", 403);
      }
      if (permit.status !== "DISPATCHED") {
        throw new DeliveryServiceError(
          "يمكن تسجيل عائق ميداني فقط للشحنات في حالة «في الطريق».",
          409
        );
      }
      const reasonMeta = EXCEPTION_REASON_OPTIONS.find(
        (r) => r.code === payload.reasonCode
      );
      if (!reasonMeta || !payload.notesAr?.trim()) {
        throw new DeliveryServiceError(
          "يجب تحديد نوع العائق الميداني وإدخال تفاصيل واضحة.",
          400
        );
      }

      const now = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.deliveryPermitRecord.update({
          where: { permitCode: permit.permitCode },
          data: {
            status: "EXCEPTION_HOLD",
            exceptionReasonCode: payload.reasonCode,
            exceptionNotesAr: payload.notesAr.trim(),
            exceptionReportedAt: now,
          },
        });
        await tx.deliveryAuditEvent.create({
          data: {
            eventId: makeCode("DAUD"),
            eventType: "DELIVERY_EXCEPTION_REPORTED",
            permitCode: permit.permitCode,
            orderCode: permit.orderCode,
            doorCode: null,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: "DISPATCHED",
            nextState: "EXCEPTION_HOLD",
            reasonAr: `تسجيل عائق ميداني (${reasonMeta.labelAr}): ${payload.notesAr.trim()}`,
            source: "LIVE",
          },
        });
      });

      const workspace = await getDeliveryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم تعليق الشحنة ${permit.permitCode} بسبب عائق ميداني (${reasonMeta.labelAr}) مع حفظ كامل السجل.`,
      };
    }

    // -------------------------------------------------------------------------
    // 6. RESOLVE EXCEPTION (Reschedule Dispatch or Return to Loading)
    // -------------------------------------------------------------------------
    case "RESOLVE_DELIVERY_EXCEPTION": {
      if (!perms.canResolveException) {
        throw new DeliveryServiceError(
          "معالجة عوائق التسليم محصورة بمسؤول التسليم أو مدير المصنع.",
          403
        );
      }
      const permit = await prisma.deliveryPermitRecord.findUnique({
        where: { permitCode: payload.permitCode },
      });
      if (!permit || permit.status !== "EXCEPTION_HOLD") {
        throw new DeliveryServiceError("الشحنة ليست في حالة عائق ميداني.", 409);
      }
      if (!payload.resolutionNoteAr?.trim()) {
        throw new DeliveryServiceError("يرجى توثيق خطة المعالجة.", 400);
      }

      await prisma.$transaction(async (tx) => {
        await tx.deliveryPermitRecord.update({
          where: { permitCode: permit.permitCode },
          data: {
            status: payload.targetStatus,
            exceptionReasonCode: null,
            exceptionNotesAr: null,
          },
        });
        await tx.deliveryAuditEvent.create({
          data: {
            eventId: makeCode("DAUD"),
            eventType: "DELIVERY_EXCEPTION_RESOLVED",
            permitCode: permit.permitCode,
            orderCode: permit.orderCode,
            doorCode: null,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: "EXCEPTION_HOLD",
            nextState: payload.targetStatus,
            reasonAr: `معالجة العائق الميداني وإعادة التوجيه إلى (${payload.targetStatus}): ${payload.resolutionNoteAr.trim()}`,
            source: "LIVE",
          },
        });
      });

      const workspace = await getDeliveryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تمت معالجة العائق وإعادة تفعيل الشحنة ${permit.permitCode}.`,
      };
    }

    // -------------------------------------------------------------------------
    // 7. CANCEL PERMIT BEFORE DISPATCH
    // -------------------------------------------------------------------------
    case "CANCEL_DELIVERY_PERMIT": {
      if (!perms.canCancelPermit) {
        throw new DeliveryServiceError("لا تملك صلاحية إلغاء إذن التسليم.", 403);
      }
      const permit = await prisma.deliveryPermitRecord.findUnique({
        where: { permitCode: payload.permitCode },
      });
      if (!permit) {
        throw new DeliveryServiceError("إذن التسليم غير موجود.", 404);
      }
      if (permit.status !== "PERMIT_ISSUED" && permit.status !== "LOADING") {
        throw new DeliveryServiceError(
          "لا يُسمح بإلغاء إذن تسليم بعد انطلاق الشاحنة أو اكتمال التسليم.",
          409
        );
      }
      if (!payload.reasonAr?.trim()) {
        throw new DeliveryServiceError("سبب إلغاء الإذن إلزامي.", 400);
      }

      await prisma.$transaction(async (tx) => {
        await tx.deliveryPermitRecord.update({
          where: { permitCode: permit.permitCode },
          data: { status: "CANCELLED" },
        });
        await tx.deliveryAuditEvent.create({
          data: {
            eventId: makeCode("DAUD"),
            eventType: "PERMIT_CANCELLED",
            permitCode: permit.permitCode,
            orderCode: permit.orderCode,
            doorCode: null,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: permit.status,
            nextState: "CANCELLED",
            reasonAr: `إلغاء إذن التسليم قبل الشحن: ${payload.reasonAr.trim()}`,
            source: "LIVE",
          },
        });
      });

      const workspace = await getDeliveryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم إلغاء إذن التسليم ${permit.permitCode} وحفظ السبب في سجل التدقيق.`,
      };
    }

    // -------------------------------------------------------------------------
    // 8. RESET DEMO DATA
    // -------------------------------------------------------------------------
    case "RESET_DEMO_DATA": {
      if (!perms.canResetDemo) {
        throw new DeliveryServiceError(
          "إعادة تعيين بيانات التسليم التجريبية محصورة بمدير المصنع فقط.",
          403
        );
      }
      await seedDeliveryData(prisma, true);
      const workspace = await getDeliveryWorkspace(payload.role);
      return {
        workspace,
        messageAr: "تمت استعادة البيانات التجريبية لشاشة التسليم والشحن بنجاح.",
      };
    }
  }
}
