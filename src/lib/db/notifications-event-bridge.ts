import { Prisma } from "@prisma/client";
import type {
  CommsEventType,
  NotificationCategoryKey,
  NotificationSeverityKey,
} from "@/domain/notifications/types";
import { prisma } from "./prisma";

/**
 * Live Cross-Screen Business Event & Internal Notification Bridge (Screen 19 — /notifications).
 *
 * Strictly enforces Screen 19 invariants:
 * - Creates real internal `CommsBusinessEvent` + scoped `CommsUserNotification` rows (`source: "LIVE"`).
 * - NEVER fabricates external WhatsApp delivery (`CommsMessageAttempt`) — external sending
 *   stays strictly gated behind honest simulation mode inside Screen 19.
 * - Deterministic `eventId` & `notificationId` prevent duplicate flood on retries.
 */

export interface LiveNotificationTarget {
  recipientUserId: string;
  recipientRole: string;
  stationScopeCode?: string | null;
}

export async function emitLiveBusinessNotification(params: {
  dedupeSlug: string;
  eventType: CommsEventType;
  subEventType?: string | null;
  entityType: "ORDER" | "DOOR" | "REVISION" | "PAYMENT" | "QUALITY" | "INVENTORY" | "SYSTEM";
  entityId: string;
  orderCode?: string | null;
  doorCode?: string | null;
  revisionCode?: string | null;
  category: NotificationCategoryKey;
  severity: NotificationSeverityKey;
  titleAr: string;
  messageAr: string;
  sourceLabelAr: string;
  actionType: string;
  actionLabelAr: string;
  actionTarget: string;
  requiresAction?: boolean;
  actorId: string;
  actorName: string;
  actorRole: string;
  recipients: LiveNotificationTarget[];
  payload?: Record<string, unknown>;
}): Promise<void> {
  try {
    const now = new Date();
    const safeSlug = params.dedupeSlug.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
    const eventId = `BEVT-LIVE-${safeSlug}`;

    const eventRecord = await prisma.commsBusinessEvent.upsert({
      where: { eventId },
      update: {},
      create: {
        eventId,
        eventType: params.eventType,
        subEventType: params.subEventType ?? null,
        entityType: params.entityType,
        entityId: params.entityId,
        orderCode: params.orderCode ?? null,
        doorCode: params.doorCode ?? null,
        revisionCode: params.revisionCode ?? null,
        actorId: params.actorId,
        actorName: params.actorName,
        actorRole: params.actorRole,
        payloadJson: (params.payload ?? {
          orderCode: params.orderCode ?? null,
          doorCode: params.doorCode ?? null,
          titleAr: params.titleAr,
        }) as unknown as Prisma.InputJsonValue,
        status: "RECORDED",
        isSimulated: false,
        source: "LIVE",
        occurredAt: now,
      },
    });

    for (const target of params.recipients) {
      const notifId = `NTF-LIVE-${safeSlug}-${target.recipientUserId}`;
      await prisma.commsUserNotification.upsert({
        where: { notificationId: notifId },
        update: {},
        create: {
          notificationId: notifId,
          eventRecordId: eventRecord.id,
          eventId: eventRecord.eventId,
          eventType: params.eventType,
          recipientUserId: target.recipientUserId,
          recipientRole: target.recipientRole,
          stationScopeCode: target.stationScopeCode ?? null,
          category: params.category,
          severity: params.severity,
          titleAr: params.titleAr,
          messageAr: params.messageAr,
          orderCode: params.orderCode ?? null,
          doorCode: params.doorCode ?? null,
          revisionCode: params.revisionCode ?? null,
          sourceLabelAr: params.sourceLabelAr,
          actionType: params.actionType,
          actionLabelAr: params.actionLabelAr,
          actionTarget: params.actionTarget,
          requiresAction: params.requiresAction ?? true,
          actionState: "OPEN",
          isSimulated: false,
          source: "LIVE",
          createdAt: now,
        },
      });
    }
  } catch {
    // Non-fatal cross-screen bridge guard
  }
}
