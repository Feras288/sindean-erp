import { Prisma } from "@prisma/client";
import { seedPortalData } from "../../../prisma/seed-portal";
import {
  buildPortalPermissions,
  PORTAL_DEMO_ACCOUNTS_LIST,
  PORTAL_DEMO_USERS,
  PORTAL_FINISH_VISUAL_PRESETS,
  PORTAL_MODEL_LABELS_AR,
  PORTAL_NON_ZATCA_STATEMENT_NOTICE_AR,
  PORTAL_ORDER_STATUS_META,
  PORTAL_PAYMENT_METHOD_META,
  PORTAL_PAYMENT_RECORDED_SUCCESS_AR,
  PORTAL_PAYMENT_STATUS_META,
  PORTAL_PENDING_PAYMENT_RULE_AR,
  PORTAL_SUPPORT_CATEGORIES,
  PORTAL_SUPPORT_STATUS_META,
  PORTAL_TICKET_RECORDED_SUCCESS_AR,
  PORTAL_UNAUTHORIZED_ORDER_MESSAGE_AR,
  resolvePortalUserProfile,
} from "@/domain/portal/config";
import {
  buildFriendlyOrderStatusMessage,
  computeOrderFinancialSummary,
  computePortalOrderProgress,
  isOrderBilledToAccount,
  isOrderVisibleToAccount,
  validatePortalImportJson,
  validatePortalPaymentSubmission,
  validatePortalSupportTicketInput,
  validateSavedTemplateLive,
} from "@/domain/portal/engine";
import {
  PORTAL_SCHEMA_VERSION,
  type PortalAccountStatementDto,
  type PortalCorrectionDetailsDto,
  type PortalDoorUnitDto,
  type PortalDraftConfigDto,
  type PortalFinishAvailabilityDto,
  type PortalNotificationDto,
  type PortalOrderDraftDto,
  type PortalOrderDto,
  type PortalOrderStatusKey,
  type PortalOrderTimelineStepDto,
  type PortalPaymentMethodKey,
  type PortalPaymentRecordDto,
  type PortalPaymentStatusKey,
  type PortalReceiptMetadataDto,
  type PortalRoleKey,
  type PortalSavedTemplateDto,
  type PortalSupportAttachmentDto,
  type PortalSupportCategoryKey,
  type PortalSupportStatusKey,
  type PortalSupportTicketDto,
  type PortalWorkspaceResponse,
} from "@/domain/portal/types";
import {
  CPQ_SCHEMA_VERSION,
  type DoorColorCode,
  type DoorModelCode,
} from "@/domain/cpq/types";
import { buildPublishedCatalogRuntimeContext } from "@/domain/cpq/published-catalog-bridge";
import {
  cleanupDemoLinkedFinancePayments,
  syncPortalPaymentToFinance,
} from "./portal-finance-orders-bridge";
import { buildPublishedRulesRuntimeContext } from "@/domain/rules-studio/published-rules-bridge";
import { buildFallbackCatalogRef } from "../../../prisma/seed-rules-studio";
import { getPublishedCatalogForConsumers } from "./catalog-studio-service";
import { getPublicFilmAvailabilityForConfigurator } from "./inventory-service";
import { getPublishedRulesForConsumers } from "./rules-studio-service";
import {
  isAutoSeedDisabled,
  isDemoToolsDisabled,
  isProductionAuthEnforced,
} from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export interface PortalSessionActorInput {
  userId?: string | null;
  iamUserId?: string | null;
  fullName?: string | null;
  email?: string | null;
  role?: string | null;
  linkedDistributorId?: string | null;
  linkedCustomerId?: string | null;
}

type PortalResolvedProfile = (typeof PORTAL_DEMO_USERS)[string];

function buildInitialsAr(name: string): string {
  const parts = name
    .replace(/^(م\.|أ\.|د\.|ف\.)\s*/u, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.slice(0, 2);
  }
  return (parts[0] ?? "س").slice(0, 2);
}

/**
 * Resolves the authoritative Portal profile strictly from PostgreSQL `IamUser` +
 * `FinanceBillingParty` in enforced/authenticated mode — NEVER falling back to
 * another customer's demo profile (P0-3 hardening).
 */
async function resolveDynamicPortalUserProfile(params: {
  role?: string | null;
  userId?: string | null;
  enforced?: boolean;
  sessionActor?: PortalSessionActorInput | null;
}): Promise<PortalResolvedProfile> {
  const strict = Boolean(params.enforced);
  const candidateId = strict
    ? (params.sessionActor?.iamUserId ??
        params.sessionActor?.userId ??
        params.userId ??
        null)
    : (params.userId ?? params.sessionActor?.iamUserId ?? null);

  if (candidateId) {
    const iamUser = await prisma.iamUser.findFirst({
      where: {
        OR: [{ userId: candidateId }, { id: candidateId }],
      },
    });

    if (iamUser) {
      if (iamUser.status === "disabled") {
        throw new PortalServiceError(
          "تم تعطيل هذا الحساب ولا يمكنه الوصول إلى البوابة.",
          403,
          "ACCOUNT_DISABLED"
        );
      }
      if (iamUser.roleId !== "distributor" && iamUser.roleId !== "customer") {
        if (strict) {
          throw new PortalServiceError(
            "هذه البوابة مخصصة لحسابات الموزعين والعملاء فقط.",
            403,
            "PORTAL_ROLE_FORBIDDEN"
          );
        }
      } else {
        const knownPreset = PORTAL_DEMO_USERS[iamUser.userId];
        const roleId: PortalRoleKey = iamUser.roleId;
        const accountType = roleId === "distributor" ? "DISTRIBUTOR" : "CUSTOMER";
        const linkedAccountId =
          roleId === "distributor"
            ? (iamUser.linkedDistributorId ?? knownPreset?.accountId ?? null)
            : (iamUser.linkedCustomerId ?? knownPreset?.accountId ?? null);

        const billingParty = linkedAccountId
          ? await prisma.financeBillingParty.findUnique({
              where: { partyId: linkedAccountId },
            })
          : null;

        const isViaDistributorCustomer =
          roleId === "customer" &&
          Boolean(iamUser.linkedDistributorId) &&
          !billingParty;

        if (knownPreset && (!linkedAccountId || linkedAccountId === knownPreset.accountId)) {
          return {
            ...knownPreset,
            displayName: iamUser.fullName || knownPreset.displayName,
            email: iamUser.email || knownPreset.email,
            mobile: iamUser.normalizedMobile || knownPreset.mobile,
            linkedDistributorId: iamUser.linkedDistributorId ?? knownPreset.linkedDistributorId,
            linkedCustomerId: iamUser.linkedCustomerId ?? knownPreset.linkedCustomerId,
          };
        }

        const effectiveAccountId = linkedAccountId ?? `UNLINKED-${iamUser.userId}`;
        const canDirectTransact = Boolean(linkedAccountId) && !isViaDistributorCustomer;

        return {
          userId: iamUser.userId,
          displayName: iamUser.fullName,
          roleId,
          roleTitleAr:
            roleId === "distributor"
              ? "موزع معتمد"
              : canDirectTransact
                ? "عميل مباشر"
                : "عميل عبر موزع",
          avatarInitials: buildInitialsAr(iamUser.fullName),
          linkedDistributorId: iamUser.linkedDistributorId ?? null,
          linkedCustomerId: iamUser.linkedCustomerId ?? null,
          accountId: effectiveAccountId,
          accountType,
          accountName: billingParty?.displayName ?? iamUser.fullName,
          city: billingParty?.city ?? "الرياض",
          mobile: billingParty?.mobile ?? iamUser.normalizedMobile,
          email: iamUser.email ?? "",
          billingRelationshipAr:
            roleId === "distributor"
              ? "حساب موزع معتمد — يتحمل سداد الطلبات الصادرة على ذمة الموزع دون تكرار الذمة على العميل النهائي."
              : canDirectTransact
                ? "عميل مباشر — يسدد التزامات طلباته مباشرة لمصنع سنديان ضمن نطاق حسابه الموثّق فقط."
                : "حساب عميل مرتبط بمتابعة طلباته فقط دون كشف حساب مباشر لدى المصنع.",
          canCreateOrders: canDirectTransact,
          canRegisterPayments: canDirectTransact,
          welcomeTitleAr:
            roleId === "distributor" ? "أهلاً بك في سنديان" : "مرحباً بك في سنديان",
          welcomeSubtitleAr:
            "تابع طلباتك وحالة التصنيع والمستندات من حسابك الموثّق لدى مصنع سنديان.",
          demoBadgeAr: roleId === "distributor" ? "موزع معتمد" : "عميل",
          demoDescriptionAr: "",
        };
      }
    }
  }

  if (strict) {
    const actorRole = params.sessionActor?.role ?? params.role;
    if (actorRole !== "distributor" && actorRole !== "customer") {
      throw new PortalServiceError(
        "هذه البوابة مخصصة لحسابات الموزعين والعملاء فقط.",
        403,
        "PORTAL_ROLE_FORBIDDEN"
      );
    }

    // Check explicit canonical IAM userId match on the verified session only
    const sessionIamId = params.sessionActor?.iamUserId ?? null;
    if (sessionIamId && PORTAL_DEMO_USERS[sessionIamId]) {
      return PORTAL_DEMO_USERS[sessionIamId]!;
    }

    // Fail-closed isolation: an authenticated external user without a linked IAM billing party
    // gets their own isolated empty account scope — NEVER falls back to another customer's account!
    const fallbackId =
      params.sessionActor?.iamUserId ?? params.sessionActor?.userId ?? "EXTERNAL-UNLINKED";
    const linkedAcc =
      actorRole === "distributor"
        ? (params.sessionActor?.linkedDistributorId ?? `UNLINKED-${fallbackId}`)
        : (params.sessionActor?.linkedCustomerId ?? `UNLINKED-${fallbackId}`);
    const displayName = params.sessionActor?.fullName ?? "حساب بوابة سنديان";
    const hasLink = !linkedAcc.startsWith("UNLINKED-");

    return {
      userId: fallbackId,
      displayName,
      roleId: actorRole,
      roleTitleAr: actorRole === "distributor" ? "موزع معتمد" : "عميل",
      avatarInitials: buildInitialsAr(displayName),
      linkedDistributorId: params.sessionActor?.linkedDistributorId ?? null,
      linkedCustomerId: params.sessionActor?.linkedCustomerId ?? null,
      accountId: linkedAcc,
      accountType: actorRole === "distributor" ? "DISTRIBUTOR" : "CUSTOMER",
      accountName: displayName,
      city: "الرياض",
      mobile: "",
      email: params.sessionActor?.email ?? "",
      billingRelationshipAr:
        "حساب بوابة موثّق — معزول ضمن نطاق الحساب المرتبط بالجلسة فقط.",
      canCreateOrders: hasLink,
      canRegisterPayments: hasLink,
      welcomeTitleAr: "مرحباً بك في سنديان",
      welcomeSubtitleAr:
        "تابع طلباتك وحالة التصنيع والمستندات من حسابك الموثّق لدى مصنع سنديان.",
      demoBadgeAr: actorRole === "distributor" ? "موزع" : "عميل",
      demoDescriptionAr: "",
    };
  }

  // Non-enforced dev/test preview mode
  return resolvePortalUserProfile({
    role: params.role,
    userId: params.userId,
  });
}

export class PortalServiceError extends Error {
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
    this.name = "PortalServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type PortalActionPayload =
  | {
      action: "UPDATE_PREFERENCES";
      role?: PortalRoleKey;
      userId?: string;
      theme?: "light" | "dark";
      compactView?: boolean;
    }
  | {
      action: "SAVE_DRAFT";
      role?: PortalRoleKey;
      userId?: string;
      draftId?: string;
      title: string;
      projectHint?: string | null;
      configuration: PortalDraftConfigDto;
    }
  | {
      action: "DUPLICATE_DRAFT";
      role?: PortalRoleKey;
      userId?: string;
      draftId: string;
    }
  | {
      action: "DELETE_DRAFT";
      role?: PortalRoleKey;
      userId?: string;
      draftId: string;
    }
  | {
      action: "PREPARE_CONFIGURATOR_HANDOFF";
      role?: PortalRoleKey;
      userId?: string;
      sourceType: "DRAFT" | "FINISH" | "CORRECTION";
      draftId?: string;
      finishCode?: DoorColorCode;
      orderCode?: string;
    }
  | {
      action: "SAVE_TEMPLATE";
      role?: PortalRoleKey;
      userId?: string;
      templateId?: string;
      title: string;
      descriptionAr?: string | null;
      configuration: PortalDraftConfigDto;
    }
  | {
      action: "DUPLICATE_TEMPLATE";
      role?: PortalRoleKey;
      userId?: string;
      templateId: string;
    }
  | {
      action: "DELETE_TEMPLATE";
      role?: PortalRoleKey;
      userId?: string;
      templateId: string;
    }
  | {
      action: "CREATE_DRAFT_FROM_TEMPLATE";
      role?: PortalRoleKey;
      userId?: string;
      templateId: string;
      overrideFinishCode?: DoorColorCode;
      draftTitle?: string;
      quantity?: number;
    }
  | {
      action: "REGISTER_PAYMENT";
      role?: PortalRoleKey;
      userId?: string;
      idempotencyKey?: string;
      orderCode: string;
      amountMinor: number;
      method: PortalPaymentMethodKey;
      reference: string;
      paidAt: string;
      notesAr?: string | null;
      receiptFile?: {
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        previewDataUrl?: string | null;
      } | null;
    }
  | {
      action: "SUBMIT_SUPPORT_TICKET";
      role?: PortalRoleKey;
      userId?: string;
      orderCode: string;
      category: PortalSupportCategoryKey;
      title: string;
      description: string;
      contactPhone?: string | null;
      attachments?: Array<{
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        previewDataUrl?: string | null;
      }>;
    }
  | {
      action: "ADD_TICKET_REPLY";
      role?: PortalRoleKey;
      userId?: string;
      ticketId: string;
      message: string;
    }
  | {
      action: "MARK_NOTIFICATION_READ";
      role?: PortalRoleKey;
      userId?: string;
      notificationId: string;
    }
  | {
      action: "MARK_ALL_NOTIFICATIONS_READ";
      role?: PortalRoleKey;
      userId?: string;
    }
  | {
      action: "IMPORT_PORTAL_JSON";
      role?: PortalRoleKey;
      userId?: string;
      rawJson: string;
      confirmApply?: boolean;
    }
  // Explicitly forbidden external actions — always rejected with 403 server-side!
  | {
      action:
        | "CONFIRM_PAYMENT_SELF"
        | "APPROVE_ORDER_SELF"
        | "MODIFY_INVENTORY_SELF"
        | "FORCE_DOOR_READY_SELF";
      role?: PortalRoleKey;
      userId?: string;
      targetId?: string;
    }
  // Explicitly marked DEMO simulation controls (?demo=1 panel only)
  | {
      action: "DEMO_SIMULATE_ORDER_PROGRESS";
      role?: PortalRoleKey;
      userId?: string;
      orderCode: string;
    }
  | {
      action: "DEMO_SIMULATE_IMPORT_PAYMENT_CONFIRMATION";
      role?: PortalRoleKey;
      userId?: string;
      paymentId: string;
    }
  | {
      action: "DEMO_SIMULATE_TICKET_UPDATE";
      role?: PortalRoleKey;
      userId?: string;
      ticketId: string;
      nextStatus: PortalSupportStatusKey;
      staffReplyAr?: string;
    }
  | {
      action: "DEMO_SIMULATE_NOTIFICATION";
      role?: PortalRoleKey;
      userId?: string;
    }
  | {
      action: "DEMO_TOGGLE_FINISH_AVAILABILITY";
      role?: PortalRoleKey;
      userId?: string;
      finishId: DoorColorCode;
    }
  | {
      action: "DEMO_RESET_PORTAL";
      role?: PortalRoleKey;
      userId?: string;
    };

let activePortalSeedPromise: Promise<void> | null = null;

async function ensurePortalSeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activePortalSeedPromise) {
    await activePortalSeedPromise;
    return;
  }
  const count = await prisma.portalOrderRecord.count();
  if (count > 0) return;

  activePortalSeedPromise = seedPortalData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activePortalSeedPromise = null;
    });
  await activePortalSeedPromise;
}

function makeUniqueCode(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${Date.now().toString().slice(-5)}-${rand}`;
}

/**
 * Fetches strictly sanitized binary finish availability from Screen 14 + Screen 16-catalog,
 * applying any optional Demo Panel availability override without EVER exposing stock quantities!
 */
async function loadSanitizedFinishes(
  publishedCatalog: ReturnType<typeof buildPublishedCatalogRuntimeContext> | null
): Promise<PortalFinishAvailabilityDto[]> {
  const [filmsRes, overrideRow] = await Promise.all([
    getPublicFilmAvailabilityForConfigurator().catch(() => null),
    prisma.portalDemoOverride.findUnique({ where: { id: "singleton" } }),
  ]);

  const overrides =
    (overrideRow?.finishOverridesJson as Partial<Record<DoorColorCode, boolean>> | null) ??
    {};

  const filmsByCode = new Map<string, { available: boolean }>();
  if (filmsRes && Array.isArray(filmsRes.finishes)) {
    for (const f of filmsRes.finishes) {
      filmsByCode.set(f.finishCode, { available: Boolean(f.availableForNewOrders) });
    }
  }

  const orderedCodes: DoorColorCode[] = [
    "snow_white",
    "light_oak",
    "natural_teak",
    "charcoal_gray",
    "dark_walnut",
  ];

  return orderedCodes.map((code) => {
    const preset = PORTAL_FINISH_VISUAL_PRESETS[code];
    const catFinish = publishedCatalog?.finishesByCode[code];
    const published = catFinish ? catFinish.status === "ACTIVE" : true;

    let externallyAvailable: boolean | null = null;
    if (typeof overrides[code] === "boolean") {
      externallyAvailable = published ? overrides[code]! : false;
    } else if (filmsByCode.has(code)) {
      externallyAvailable = published ? filmsByCode.get(code)!.available : false;
    } else if (catFinish) {
      externallyAvailable =
        published && Boolean(catFinish.availableForNewOrders);
    }

    const availabilityLabelAr =
      externallyAvailable === true
        ? "متوفر"
        : externallyAvailable === false
          ? "غير متوفر حالياً"
          : "تعذر التحقق من توفر اللون في بيانات العرض الحالية.";

    return {
      finishId: code,
      sku: catFinish?.sku ?? preset.sku,
      nameAr: catFinish?.nameAr ?? preset.nameAr,
      finishTypeAr: preset.finishTypeAr,
      descriptionAr: preset.descriptionAr,
      baseHex: catFinish?.baseHex ?? preset.baseHex,
      grainHex: catFinish?.grainHex ?? preset.grainHex,
      highlightHex: catFinish?.highlightHex ?? preset.highlightHex,
      patternKind: preset.patternKind,
      published,
      externallyAvailable,
      availabilityLabelAr,
      technicalNoteAr:
        "التوافق الفني مع الموديل وسعة الكمية المطلوبة يُتحقق منها آلياً عند تكوين الطلب واعتماده.",
      alternativeFinishIds: preset.alternativeFinishIds,
    };
  });
}

/**
 * Reconciles live ProductionBoardDoor units for ORD-2026-0042 if present in DB,
 * stripping ALL internal factory fields (operators, station timers, holds internals).
 */
async function reconcileLiveOrd42Doors(
  fallbackDoors: PortalDoorUnitDto[]
): Promise<PortalDoorUnitDto[]> {
  const boardDoors = await prisma.productionBoardDoor.findMany({
    where: { orderCode: "ORD-2026-0042" },
    orderBy: { doorCode: "asc" },
  });

  if (boardDoors.length !== 12) {
    return fallbackDoors;
  }

  return boardDoors.map((d) => {
    let productionState: PortalDoorUnitDto["productionState"] = "IN_PRODUCTION";
    let qualityState: PortalDoorUnitDto["qualityState"] = "PENDING";

    if (d.delivered) {
      productionState = "DELIVERED";
      qualityState = "PASSED";
    } else if (d.locationKind === "ready" && d.qualityStatus === "PASSED") {
      productionState = "READY";
      qualityState = "PASSED";
    } else if (d.isRework || d.qualityStatus === "REWORK_REQUIRED") {
      productionState = "REWORK";
      qualityState = "REWORK_REQUIRED";
    } else if (d.isStopped || d.locationKind === "quality_hold") {
      productionState = "ON_HOLD";
      qualityState = "PENDING";
    } else if (d.locationKind === "quality_queue") {
      productionState = "QUALITY_CHECK";
      qualityState = "PENDING";
    } else if (d.locationStation === "PACKAGING") {
      productionState = "PACKAGING_PENDING_QC";
      qualityState = "PENDING";
    } else {
      productionState = "IN_PRODUCTION";
      qualityState = "PENDING";
    }

    const modelId = (
      d.modelCode === "LINE-H" || d.modelCode === "GLASS-S"
        ? d.modelCode
        : "FLAT"
    ) as DoorModelCode;
    const finishId = (
      d.colorCode in PORTAL_FINISH_VISUAL_PRESETS ? d.colorCode : "snow_white"
    ) as DoorColorCode;

    return {
      doorId: d.doorCode,
      orderId: d.orderCode,
      modelId,
      modelNameAr: PORTAL_MODEL_LABELS_AR[modelId],
      finishId,
      finishNameAr: d.colorNameAr,
      widthMm: d.widthMm,
      heightMm: d.heightMm,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      productionState,
      qualityState,
    };
  });
}

function mapPaymentRow(row: {
  paymentId: string;
  orderCode: string;
  payerAccountId: string;
  payerName: string;
  amountMinor: number;
  method: string;
  reference: string;
  paidAt: Date;
  recordedAt: Date;
  status: string;
  confirmedAt: Date | null;
  confirmedBy: string | null;
  confirmationReference: string | null;
  rejectedAt: Date | null;
  rejectionReasonAr: string | null;
  receiptMetadataJson: unknown;
  notesAr: string | null;
  source: string;
}): PortalPaymentRecordDto {
  const method = (
    row.method in PORTAL_PAYMENT_METHOD_META ? row.method : "BANK_TRANSFER"
  ) as PortalPaymentMethodKey;
  const status = (
    row.status in PORTAL_PAYMENT_STATUS_META
      ? row.status
      : "PENDING_CONFIRMATION"
  ) as PortalPaymentStatusKey;

  return {
    paymentId: row.paymentId,
    orderCode: row.orderCode,
    payerAccountId: row.payerAccountId,
    payerName: row.payerName,
    amountMinor: row.amountMinor,
    method,
    methodLabelAr: PORTAL_PAYMENT_METHOD_META[method].labelAr,
    reference: row.reference,
    paidAt: row.paidAt.toISOString(),
    recordedAt: row.recordedAt.toISOString(),
    status,
    statusLabelAr: PORTAL_PAYMENT_STATUS_META[status].labelAr,
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    confirmedBy: row.confirmedBy,
    confirmationReference: row.confirmationReference,
    rejectedAt: row.rejectedAt ? row.rejectedAt.toISOString() : null,
    rejectionReasonAr: row.rejectionReasonAr,
    receiptMetadata:
      (row.receiptMetadataJson as PortalReceiptMetadataDto | null) ?? null,
    notesAr: row.notesAr,
    source: row.source,
  };
}

function buildCatalogRefLite(
  rawCatalog: Awaited<ReturnType<typeof getPublishedCatalogForConsumers>> | null
) {
  if (!rawCatalog) {
    return { ...buildFallbackCatalogRef(), materials: [] };
  }
  return {
    catalogVersion: rawCatalog.catalogVersion,
    models: rawCatalog.models,
    finishes: rawCatalog.finishes,
    locks: rawCatalog.locks,
    framesAndTrims: rawCatalog.framesAndTrims,
    materials: [],
    compatibilityByPair: Object.fromEntries(
      rawCatalog.compatibilityRules.map((c) => [
        `${c.modelCode}::${c.finishCode}`,
        { compatible: c.compatible, blockReasonAr: c.blockReasonAr },
      ])
    ),
    vatRate: rawCatalog.pricingPolicy?.vatRate ?? 0.15,
  };
}

/**
 * Loads the complete strictly-scoped Portal Workspace for the requested external user.
 */
export async function getPortalWorkspace(params: {
  role?: string | null;
  userId?: string | null;
  requestedOrderId?: string | null;
  enforced?: boolean;
  sessionActor?: PortalSessionActorInput | null;
}): Promise<PortalWorkspaceResponse> {
  await ensurePortalSeeded();

  const userDef = await resolveDynamicPortalUserProfile({
    role: params.role,
    userId: params.userId,
    enforced: params.enforced,
    sessionActor: params.sessionActor,
  });
  const permissions = buildPortalPermissions(userDef);
  const generatedAt = new Date().toISOString();

  // Load published catalog & rules live for template validation & finish sync
  const [rawCatalog, rawRules, prefRow] = await Promise.all([
    getPublishedCatalogForConsumers(false).catch(() => null),
    getPublishedRulesForConsumers().catch(() => null),
    prisma.portalUserPreference.findUnique({
      where: { userId: userDef.userId },
    }),
  ]);

  const publishedCatalog = rawCatalog
    ? buildPublishedCatalogRuntimeContext(rawCatalog)
    : null;
  const publishedRules = rawRules
    ? buildPublishedRulesRuntimeContext(rawRules, buildCatalogRefLite(rawCatalog))
    : null;

  const finishes = await loadSanitizedFinishes(publishedCatalog);

  // Load ALL orders then strictly enforce account-scope isolation on the server!
  const [
    allOrderRows,
    draftRows,
    templateRows,
    accountPaymentRows,
    ticketRows,
    notificationRows,
  ] = await Promise.all([
    prisma.portalOrderRecord.findMany({
      orderBy: [{ latestEventAt: "desc" }],
    }),
    prisma.portalOrderDraft.findMany({
      where: { ownerAccountId: userDef.accountId },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.portalSavedTemplate.findMany({
      where: { ownerAccountId: userDef.accountId },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.portalPaymentRecord.findMany({
      where: { payerAccountId: userDef.accountId },
      orderBy: { recordedAt: "desc" },
    }),
    prisma.portalSupportTicket.findMany({
      where: { ownerAccountId: userDef.accountId },
      include: { messages: { orderBy: { createdAt: "asc" } } },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.portalNotification.findMany({
      where: {
        recipientUserId: userDef.userId,
        ownerAccountId: userDef.accountId,
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  // Strict server-side scope filter
  const scopedOrderRows = allOrderRows.filter((row) =>
    isOrderVisibleToAccount(
      {
        customerPartyId: row.customerPartyId,
        distributorPartyId: row.distributorPartyId,
        billingPartyId: row.billingPartyId,
      },
      { accountId: userDef.accountId, accountType: userDef.accountType }
    )
  );

  // Check if user requested a specific orderCode via URL that is outside their scope (Scenario 22!)
  let accessBlockedErrorAr: string | null = null;
  if (params.requestedOrderId && params.requestedOrderId.trim()) {
    const reqCode = params.requestedOrderId.trim().toUpperCase();
    const allowed = scopedOrderRows.some(
      (r) => r.orderCode.toUpperCase() === reqCode
    );
    if (!allowed) {
      accessBlockedErrorAr = PORTAL_UNAUTHORIZED_ORDER_MESSAGE_AR;
    }
  }

  // Group scoped payments by orderCode for single-source-of-truth balance calculation
  const allPaymentsForVisibleOrders = await prisma.portalPaymentRecord.findMany({
    where: {
      orderCode: { in: scopedOrderRows.map((o) => o.orderCode) },
    },
    orderBy: { recordedAt: "desc" },
  });

  const paymentsByOrder = new Map<string, PortalPaymentRecordDto[]>();
  for (const row of allPaymentsForVisibleOrders) {
    const mapped = mapPaymentRow(row);
    const list = paymentsByOrder.get(row.orderCode) ?? [];
    list.push(mapped);
    paymentsByOrder.set(row.orderCode, list);
  }

  const openTicketsByOrder = new Map<string, number>();
  for (const tk of ticketRows) {
    if (tk.status !== "RESOLVED" && tk.status !== "CLOSED") {
      openTicketsByOrder.set(
        tk.orderCode,
        (openTicketsByOrder.get(tk.orderCode) ?? 0) + 1
      );
    }
  }

  // Reconcile live ORD-2026-0042 doors from ProductionBoardDoor if visible
  const hasOrd42 = scopedOrderRows.some((r) => r.orderCode === "ORD-2026-0042");
  const liveOrd42Doors = hasOrd42
    ? await reconcileLiveOrd42Doors(
        (scopedOrderRows.find((r) => r.orderCode === "ORD-2026-0042")
          ?.doorUnitsJson as unknown as PortalDoorUnitDto[]) ?? []
      )
    : [];

  // Map orders with Single Source of Truth progress & financial rules
  const orders: PortalOrderDto[] = scopedOrderRows.map((row) => {
    const doorUnits =
      row.orderCode === "ORD-2026-0042"
        ? liveOrd42Doors
        : ((row.doorUnitsJson as unknown as PortalDoorUnitDto[]) ?? []);

    const progress = computePortalOrderProgress(doorUnits);

    // Derive confirmed & pending strictly from PortalPaymentRecord when present for this order,
    // ensuring single source of truth whenever a new payment is recorded or confirmed!
    const orderPayList = paymentsByOrder.get(row.orderCode) ?? [];
    const computedConfirmed =
      orderPayList.length > 0
        ? orderPayList
            .filter((p) => p.status === "CONFIRMED")
            .reduce((acc, p) => acc + p.amountMinor, 0)
        : row.confirmedPaidMinor;
    const computedPending =
      orderPayList.length > 0
        ? orderPayList
            .filter((p) => p.status === "PENDING_CONFIRMATION")
            .reduce((acc, p) => acc + p.amountMinor, 0)
        : row.pendingPaidMinor;

    const fin = computeOrderFinancialSummary({
      approvedTotalMinor: row.approvedTotalMinor,
      confirmedPaidMinor: computedConfirmed,
      pendingPaidMinor: computedPending,
      currentlyDueMinor: row.currentlyDueMinor,
    });

    const isCurrentAccountBillingParty = isOrderBilledToAccount(
      { billingPartyId: row.billingPartyId },
      userDef.accountId
    );
    // Customer-via-distributor NEVER sees distributor financial totals or owes distributor debt!
    const canViewFinancials =
      isCurrentAccountBillingParty ||
      (userDef.accountType === "DISTRIBUTOR" &&
        row.distributorPartyId === userDef.accountId);

    // Derive dynamic status if progress / payment state evolved in demo simulation
    let effectiveStatus = row.orderStatus as PortalOrderStatusKey;
    if (
      effectiveStatus !== "DELIVERED" &&
      effectiveStatus !== "CANCELLED" &&
      effectiveStatus !== "REJECTED" &&
      effectiveStatus !== "CORRECTION_REQUIRED"
    ) {
      if (progress.isFullyReady) {
        effectiveStatus =
          fin.unpaidBalanceMinor > 0 ? "AWAITING_PAYMENT" : "ARRANGING_DELIVERY";
      }
    }

    const statusMeta =
      PORTAL_ORDER_STATUS_META[effectiveStatus] ??
      PORTAL_ORDER_STATUS_META.IN_PRODUCTION;

    const deliveryConditionNoticeAr =
      progress.isFullyReady &&
      effectiveStatus !== "DELIVERED" &&
      fin.unpaidBalanceMinor > 0
        ? "جميع الأبواب جاهزة بعد فحص الجودة، وتعتمد إجراءات إصدار إذن التسليم والشحن على استكمال وتأكيد السداد وفق الشروط المعتمدة."
        : null;

    const modelsSet = Array.from(new Set(doorUnits.map((u) => u.modelNameAr)));
    const finishesSet = Array.from(new Set(doorUnits.map((u) => u.finishNameAr)));

    const billingPartyName =
      row.billingPartyType === "DISTRIBUTOR"
        ? row.distributorName ?? "الموزع المعتمد"
        : row.customerName;

    return {
      orderId: row.orderCode,
      customerId: row.customerPartyId,
      customerName: row.customerName,
      distributorId:
        userDef.accountType === "DISTRIBUTOR" ? row.distributorPartyId : null,
      distributorName:
        userDef.accountType === "DISTRIBUTOR" ? row.distributorName : null,
      billingPartyId: row.billingPartyId,
      billingPartyType: row.billingPartyType as "CUSTOMER" | "DISTRIBUTOR",
      billingPartyName,
      isCurrentAccountBillingParty,
      canViewFinancials,
      projectName: row.projectName,
      city: row.city,
      orderStatus: effectiveStatus,
      statusLabelAr: statusMeta.labelAr,
      friendlyStatusMessageAr: buildFriendlyOrderStatusMessage({
        orderStatus: effectiveStatus,
        progress,
        unpaidBalanceMinor: fin.unpaidBalanceMinor,
        pendingPaidMinor: computedPending,
        isCurrentAccountBillingParty,
      }),
      specVersion: row.specVersion,
      revisions: Array.isArray(row.revisionsJson)
        ? (row.revisionsJson as string[])
        : [],
      createdAt: row.orderCreatedAt.toISOString(),
      expectedReadyAt: row.expectedReadyAt
        ? row.expectedReadyAt.toISOString()
        : null,
      expectedDeliveryAt: row.expectedDeliveryAt
        ? row.expectedDeliveryAt.toISOString()
        : null,
      confirmedDeliveryAt: row.confirmedDeliveryAt
        ? row.confirmedDeliveryAt.toISOString()
        : null,
      latestEventAt: row.latestEventAt.toISOString(),
      approvedTotalMinor: canViewFinancials ? row.approvedTotalMinor : null,
      confirmedPaidMinor: canViewFinancials ? computedConfirmed : null,
      pendingPaidMinor: canViewFinancials ? computedPending : null,
      unpaidBalanceMinor: canViewFinancials ? fin.unpaidBalanceMinor : null,
      currentlyDueMinor: canViewFinancials ? fin.currentlyDueMinor : null,
      paymentStatusLabelAr: canViewFinancials ? fin.paymentStatusLabelAr : null,
      paymentTermsAr: canViewFinancials ? row.paymentTermsAr : null,
      deliveryConditionNoticeAr,
      doorUnits,
      progress,
      modelsSummaryAr: modelsSet,
      finishesSummaryAr: finishesSet,
      timeline:
        (row.timelineEventsJson as unknown as PortalOrderTimelineStepDto[]) ??
        [],
      correctionDetails:
        (row.correctionDetailsJson as unknown as PortalCorrectionDetailsDto | null) ??
        null,
      openTicketsCount: openTicketsByOrder.get(row.orderCode) ?? 0,
      source: row.source,
    };
  });

  // Map Drafts
  const drafts: PortalOrderDraftDto[] = draftRows.map((d) => ({
    draftId: d.draftId,
    cpqDraftCode: d.cpqDraftCode,
    ownerAccountId: d.ownerAccountId,
    createdByUserId: d.createdByUserId,
    title: d.title,
    projectHint: d.projectHint,
    configuration: d.configurationJson as unknown as PortalDraftConfigDto,
    status: d.status === "CORRECTION_DRAFT" ? "CORRECTION_DRAFT" : "DRAFT",
    updatedAt: d.updatedAt.toISOString(),
    createdAt: d.createdAt.toISOString(),
  }));

  // Map Saved Templates with live validation against Published Catalog + Rules + Screen 14 Finishes
  const savedTemplates: PortalSavedTemplateDto[] = templateRows.map((t) => {
    const snap = t.configurationSnapshotJson as unknown as PortalDraftConfigDto & {
      savedUnitPriceMinor?: number | null;
      savedCatalogVersion?: string | null;
    };
    const validation = validateSavedTemplateLive({
      config: snap,
      savedUnitPriceMinor: snap.savedUnitPriceMinor ?? null,
      finishes,
      publishedCatalog,
      publishedRules,
    });
    return {
      templateId: t.templateId,
      ownerAccountId: t.ownerAccountId,
      title: t.title,
      descriptionAr: t.descriptionAr,
      configurationSnapshot: {
        ...snap,
        savedUnitPriceMinor: snap.savedUnitPriceMinor ?? null,
        savedCatalogVersion: snap.savedCatalogVersion ?? null,
      },
      historicallyUsedInOrder: t.historicallyUsedInOrder,
      validation,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  });

  // Map Scoped Account Payments & Build Account Statement (strictly billingPartyId === userDef.accountId!)
  const payments = accountPaymentRows.map(mapPaymentRow);
  const billedApprovedOrders = orders.filter(
    (o) =>
      o.isCurrentAccountBillingParty &&
      (o.approvedTotalMinor ?? 0) > 0 &&
      o.orderStatus !== "CORRECTION_REQUIRED" &&
      o.orderStatus !== "CANCELLED" &&
      o.orderStatus !== "REJECTED"
  );

  const statement: PortalAccountStatementDto = permissions.canViewOwnStatement
    ? {
        isAvailableForAccount: true,
        unavailableReasonAr: null,
        billingAccountId: userDef.accountId,
        billingAccountName: userDef.accountName,
        openingBalanceMinor: 0,
        approvedOrdersTotalMinor: billedApprovedOrders.reduce(
          (sum, o) => sum + (o.approvedTotalMinor ?? 0),
          0
        ),
        confirmedPaymentsTotalMinor: billedApprovedOrders.reduce(
          (sum, o) => sum + (o.confirmedPaidMinor ?? 0),
          0
        ),
        unpaidBalanceMinor: billedApprovedOrders.reduce(
          (sum, o) => sum + (o.unpaidBalanceMinor ?? 0),
          0
        ),
        currentlyDueMinor: billedApprovedOrders.reduce(
          (sum, o) => sum + (o.currentlyDueMinor ?? 0),
          0
        ),
        pendingPaymentsTotalMinor: payments
          .filter((p) => p.status === "PENDING_CONFIRMATION")
          .reduce((sum, p) => sum + p.amountMinor, 0),
        nonZatcaDisclaimerAr: PORTAL_NON_ZATCA_STATEMENT_NOTICE_AR,
        pendingRuleDisclaimerAr: PORTAL_PENDING_PAYMENT_RULE_AR,
        orders: billedApprovedOrders.map((o) => ({
          orderCode: o.orderId,
          projectName: o.projectName,
          approvedAt: o.createdAt,
          approvedTotalMinor: o.approvedTotalMinor ?? 0,
          confirmedPaidMinor: o.confirmedPaidMinor ?? 0,
          pendingPaidMinor: o.pendingPaidMinor ?? 0,
          unpaidBalanceMinor: o.unpaidBalanceMinor ?? 0,
          currentlyDueMinor: o.currentlyDueMinor ?? 0,
          paymentStatusLabelAr: o.paymentStatusLabelAr ?? "—",
        })),
        payments,
      }
    : {
        isAvailableForAccount: false,
        unavailableReasonAr:
          "الالتزام المالي للطلبات المرتبطة بهذا الحساب مسجل على حساب الموزع المعتمد، ولا يترتب على حساب العميل كشف ذمم مباشر لدى المصنع.",
        billingAccountId: userDef.accountId,
        billingAccountName: userDef.accountName,
        openingBalanceMinor: 0,
        approvedOrdersTotalMinor: 0,
        confirmedPaymentsTotalMinor: 0,
        unpaidBalanceMinor: 0,
        currentlyDueMinor: 0,
        pendingPaymentsTotalMinor: 0,
        nonZatcaDisclaimerAr: PORTAL_NON_ZATCA_STATEMENT_NOTICE_AR,
        pendingRuleDisclaimerAr: PORTAL_PENDING_PAYMENT_RULE_AR,
        orders: [],
        payments: [],
      };

  // Map Support Tickets
  const supportTickets: PortalSupportTicketDto[] = ticketRows.map((tk) => {
    const cat = (
      tk.category in PORTAL_SUPPORT_CATEGORIES ? tk.category : "OTHER"
    ) as PortalSupportCategoryKey;
    const st = (
      tk.status in PORTAL_SUPPORT_STATUS_META ? tk.status : "NEW"
    ) as PortalSupportStatusKey;
    return {
      ticketId: tk.ticketId,
      orderCode: tk.orderCode,
      ownerAccountId: tk.ownerAccountId,
      submittedByUserId: tk.submittedByUserId,
      submittedByName: tk.submittedByName,
      category: cat,
      categoryLabelAr: PORTAL_SUPPORT_CATEGORIES[cat].labelAr,
      title: tk.title,
      description: tk.description,
      contactPhone: tk.contactPhone,
      attachments:
        (tk.attachmentsJson as unknown as PortalSupportAttachmentDto[]) ?? [],
      status: st,
      statusLabelAr: PORTAL_SUPPORT_STATUS_META[st].labelAr,
      createdAt: tk.createdAt.toISOString(),
      updatedAt: tk.updatedAt.toISOString(),
      messages: tk.messages.map((m) => ({
        messageId: m.messageId,
        ticketId: m.ticketId,
        authorId: m.authorId,
        authorName: m.authorName,
        authorType:
          m.authorType === "FACTORY_SUPPORT" ? "FACTORY_SUPPORT" : "USER",
        message: m.message,
        isSimulatedStaffReply: m.isSimulatedStaffReply,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  });

  // Map Notifications
  const notifications: PortalNotificationDto[] = notificationRows.map((n) => ({
    notificationId: n.notificationId,
    recipientUserId: n.recipientUserId,
    ownerAccountId: n.ownerAccountId,
    eventType: n.eventType,
    orderCode: n.orderCode,
    ticketId: n.ticketId,
    paymentId: n.paymentId,
    titleAr: n.titleAr,
    messageAr: n.messageAr,
    actionType: n.actionType as PortalNotificationDto["actionType"],
    actionLabelAr: n.actionLabelAr,
    actionTarget: n.actionTarget,
    requiresAction: n.requiresAction,
    actionCompleted: n.actionCompleted,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    isSimulated: n.isSimulated,
    createdAt: n.createdAt.toISOString(),
  }));

  // Summary KPIs derived exclusively from scoped arrays (Single Source of Truth)
  const activeOrdersCount = orders.filter((o) => {
    const cat = PORTAL_ORDER_STATUS_META[o.orderStatus]?.category;
    return cat === "active" || cat === "needs_action";
  }).length;
  const needsActionCount = orders.filter(
    (o) => o.orderStatus === "CORRECTION_REQUIRED"
  ).length;
  const readyOrdersCount = orders.filter(
    (o) => PORTAL_ORDER_STATUS_META[o.orderStatus]?.category === "ready"
  ).length;

  return {
    schemaVersion: PORTAL_SCHEMA_VERSION,
    generatedAt,
    catalogVersion: publishedCatalog?.catalogVersion ?? "CAT-V2",
    rulesVersion: publishedRules?.rulesVersion ?? "RULES-V2",
    portalUser: {
      userId: userDef.userId,
      displayName: userDef.displayName,
      roleId: userDef.roleId,
      roleTitleAr: userDef.roleTitleAr,
      linkedCustomerId: userDef.linkedCustomerId,
      linkedDistributorId: userDef.linkedDistributorId,
      accountStatus: "active",
      avatarInitials: userDef.avatarInitials,
      preferences: {
        theme: prefRow?.theme === "dark" ? "dark" : "light",
        compactView: Boolean(prefRow?.compactView),
      },
    },
    linkedAccount: {
      accountId: userDef.accountId,
      accountType: userDef.accountType,
      displayName: userDef.accountName,
      city: userDef.city,
      mobile: userDef.mobile,
      email: userDef.email,
      billingRelationshipAr: userDef.billingRelationshipAr,
      status: "ACTIVE",
      canCreateOrders: userDef.canCreateOrders,
      canRegisterPayments: userDef.canRegisterPayments,
    },
    permissions,
    summary: {
      activeOrdersCount,
      needsActionCount,
      readyOrdersCount,
      draftsCount: drafts.length,
      templatesCount: savedTemplates.length,
      openTicketsCount: supportTickets.filter(
        (t) => t.status !== "RESOLVED" && t.status !== "CLOSED"
      ).length,
      unreadNotificationsCount: notifications.filter((n) => !n.readAt).length,
      unpaidBalanceMinor: statement.unpaidBalanceMinor,
      pendingPaymentsMinor: statement.pendingPaymentsTotalMinor,
    },
    orders,
    drafts,
    savedTemplates,
    finishes,
    statement,
    payments,
    supportTickets,
    notifications,
    demoAccounts:
      isDemoToolsDisabled() || isProductionAuthEnforced()
        ? []
        : PORTAL_DEMO_ACCOUNTS_LIST,
    accessBlockedErrorAr,
  };
}

/**
 * Fetches a single order strictly enforcing account scope (returns 403 if outside scope!).
 */
export async function getScopedPortalOrder(params: {
  role?: string | null;
  userId?: string | null;
  orderCode: string;
  enforced?: boolean;
  sessionActor?: PortalSessionActorInput | null;
}): Promise<PortalOrderDto> {
  const ws = await getPortalWorkspace({
    role: params.role,
    userId: params.userId,
    enforced: params.enforced,
    sessionActor: params.sessionActor,
  });
  const found = ws.orders.find(
    (o) => o.orderId.toUpperCase() === params.orderCode.trim().toUpperCase()
  );
  if (!found) {
    throw new PortalServiceError(
      PORTAL_UNAUTHORIZED_ORDER_MESSAGE_AR,
      403,
      "ORDER_OUT_OF_SCOPE"
    );
  }
  return found;
}

/**
 * Materializes a real ConfiguratorDraft row in PostgreSQL so Screen 03 (/configurator?draft=...)
 * opens seamlessly with the user's draft, finish, or correction specs!
 */
async function syncPortalDraftToCpqDraft(params: {
  /** P0-1: owning external billing account & IAM user (strict CPQ draft isolation). */
  ownerAccountId: string;
  ownerUserId: string;
  draftCode: string;
  roleId: PortalRoleKey;
  accountName: string;
  city: string;
  mobile: string;
  title: string;
  config: PortalDraftConfigDto;
}): Promise<string> {
  const cpqRole = params.roleId === "distributor" ? "distributor" : "coordinator";
  const lines = [
    {
      lineId: "LN-01",
      quantity: Math.max(1, params.config.quantity || 1),
      locationNote: params.title,
      notes: params.config.notes ?? "",
      configuration: {
        leafType: "single",
        openingWidthMm: params.config.widthMm || 900,
        openingHeightMm: params.config.heightMm || 2100,
        wallThicknessMm: params.config.wallThicknessMm || 150,
        model: params.config.modelCode || "FLAT",
        color: params.config.finishCode || "snow_white",
        hingeSide: params.config.hingeSide || "right",
        swingDirection: params.config.swingDirection || "push",
        frameOption: params.config.frameOption || "with_frame",
        architraveOption: params.config.architraveOption || "both_sides",
        lockType: params.config.lockType || "standard",
      },
    },
  ];

  await prisma.configuratorDraft.upsert({
    where: { draftCode: params.draftCode },
    update: {
      roleContext: cpqRole,
      linesJson: lines as unknown as Prisma.InputJsonValue,
      notes: params.title,
      status: "DRAFT",
      ownerAccountId: params.ownerAccountId,
      ownerUserId: params.ownerUserId,
    },
    create: {
      draftCode: params.draftCode,
      ownerAccountId: params.ownerAccountId,
      ownerUserId: params.ownerUserId,
      schemaVersion: CPQ_SCHEMA_VERSION,
      roleContext: cpqRole,
      customerSnapshotJson: {
        id: params.draftCode,
        name: params.accountName,
        mobile: params.mobile.replace(/\s+/g, ""),
        city: params.city,
        address: params.city,
        segment: params.roleId === "distributor" ? "distributor" : "contractor",
      } as unknown as Prisma.InputJsonValue,
      linesJson: lines as unknown as Prisma.InputJsonValue,
      attachmentsMetaJson: [] as unknown as Prisma.InputJsonValue,
      paymentInfoJson: {
        hasPreliminaryDeposit: false,
        depositAmountSar: null,
        paymentMethod: "bank_transfer",
        referenceCode: "",
        collectionNote: "",
      } as unknown as Prisma.InputJsonValue,
      notes: params.title,
      status: "DRAFT",
    },
  });

  return params.draftCode;
}

/**
 * Executes all Portal mutations with strict server-side RBAC & Account Scope enforcement.
 */
export async function executePortalAction(
  payload: PortalActionPayload,
  context?: {
    enforced?: boolean;
    sessionActor?: PortalSessionActorInput | null;
  }
): Promise<{
  workspace: PortalWorkspaceResponse;
  messageAr: string;
  meta?: Record<string, unknown>;
}> {
  await ensurePortalSeeded();

  const userDef = await resolveDynamicPortalUserProfile({
    role: payload.role ?? null,
    userId: payload.userId ?? null,
    enforced: context?.enforced,
    sessionActor: context?.sessionActor,
  });
  const permissions = buildPortalPermissions(userDef);

  switch (payload.action) {
    // -----------------------------------------------------------------------
    // STRICTLY FORBIDDEN EXTERNAL ACTIONS (Server-Side 403 RBAC Guard!)
    // -----------------------------------------------------------------------
    case "CONFIRM_PAYMENT_SELF":
    case "APPROVE_ORDER_SELF":
    case "MODIFY_INVENTORY_SELF":
    case "FORCE_DOOR_READY_SELF": {
      throw new PortalServiceError(
        "هذا الإجراء التشغيلي مخصص لفريق مصنع سنديان المختص فقط ولا يمكن تنفيذه من بوابة الموزع أو العميل.",
        403,
        "FORBIDDEN_EXTERNAL_ACTION"
      );
    }

    // -----------------------------------------------------------------------
    // 1. Display Preferences (Never changes official commercial identity!)
    // -----------------------------------------------------------------------
    case "UPDATE_PREFERENCES": {
      const theme = payload.theme === "dark" ? "dark" : "light";
      const compactView = Boolean(payload.compactView);
      await prisma.portalUserPreference.upsert({
        where: { userId: userDef.userId },
        update: { theme, compactView },
        create: { userId: userDef.userId, theme, compactView },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: "تم حفظ تفضيلات العرض الشخصية في البوابة.",
      };
    }

    // -----------------------------------------------------------------------
    // 2. Drafts Management (Save / Rename / Duplicate / Delete — NEVER approves!)
    // -----------------------------------------------------------------------
    case "SAVE_DRAFT": {
      if (!permissions.canManageDrafts) {
        throw new PortalServiceError(
          "حسابك الحالي مخصص للمتابعة فقط ولا يملك صلاحية إنشاء أو تعديل مسودات الطلبات.",
          403
        );
      }
      const cleanTitle = payload.title.trim();
      if (cleanTitle.length < 3) {
        throw new PortalServiceError(
          "يرجى إدخال عنوان واضح للمسودة (3 أحرف على الأقل).",
          400
        );
      }

      if (payload.draftId) {
        const existing = await prisma.portalOrderDraft.findUnique({
          where: { draftId: payload.draftId },
        });
        if (!existing || existing.ownerAccountId !== userDef.accountId) {
          throw new PortalServiceError(
            "ليس لديك صلاحية تعديل هذه المسودة أو أنها غير موجودة.",
            403
          );
        }
        await prisma.portalOrderDraft.update({
          where: { draftId: payload.draftId },
          data: {
            title: cleanTitle,
            projectHint: payload.projectHint ?? existing.projectHint,
            configurationJson:
              payload.configuration as unknown as Prisma.InputJsonValue,
            updatedAt: new Date(),
          },
        });
        const workspace = await getPortalWorkspace({
          role: userDef.roleId,
          userId: userDef.userId,
        });
        return {
          workspace,
          messageAr: `تم تحديث المسودة «${cleanTitle}» وحفظ آخر تعديل دون تحويلها إلى طلب معتمد.`,
        };
      }

      const newDraftId = makeUniqueCode("DFT-PRT");
      await prisma.portalOrderDraft.create({
        data: {
          draftId: newDraftId,
          cpqDraftCode: null,
          ownerAccountId: userDef.accountId,
          createdByUserId: userDef.userId,
          title: cleanTitle,
          projectHint: payload.projectHint ?? null,
          configurationJson:
            payload.configuration as unknown as Prisma.InputJsonValue,
          status: "DRAFT",
          source: "LIVE",
        },
      });

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `تم حفظ المسودة الجديدة «${cleanTitle}» (${newDraftId}).`,
        meta: { draftId: newDraftId },
      };
    }

    case "DUPLICATE_DRAFT": {
      if (!permissions.canManageDrafts) {
        throw new PortalServiceError("ليس لديك صلاحية نسخ المسودات.", 403);
      }
      const orig = await prisma.portalOrderDraft.findUnique({
        where: { draftId: payload.draftId },
      });
      if (!orig || orig.ownerAccountId !== userDef.accountId) {
        throw new PortalServiceError("المسودة المطلوبة خارج نطاق حسابك.", 403);
      }
      const copyId = makeUniqueCode("DFT-PRT");
      await prisma.portalOrderDraft.create({
        data: {
          draftId: copyId,
          cpqDraftCode: null,
          ownerAccountId: userDef.accountId,
          createdByUserId: userDef.userId,
          title: `نسخة — ${orig.title}`,
          projectHint: orig.projectHint,
          configurationJson: orig.configurationJson as Prisma.InputJsonValue,
          status: "DRAFT",
          source: "LIVE",
        },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `تم إنشاء مسودة جديدة منسوخة (${copyId}) مع الإبقاء على الأصل كما هو.`,
        meta: { draftId: copyId },
      };
    }

    case "DELETE_DRAFT": {
      if (!permissions.canManageDrafts) {
        throw new PortalServiceError("ليس لديك صلاحية حذف المسودات.", 403);
      }
      const orig = await prisma.portalOrderDraft.findUnique({
        where: { draftId: payload.draftId },
      });
      if (!orig || orig.ownerAccountId !== userDef.accountId) {
        throw new PortalServiceError("المسودة المطلوبة خارج نطاق حسابك.", 403);
      }
      if (orig.status === "CORRECTION_DRAFT") {
        throw new PortalServiceError(
          "لا يمكن حذف مسودة مرتبطة بطلب سبق إرساله ويحتاج إلى تصحيح.",
          400
        );
      }
      await prisma.portalOrderDraft.delete({
        where: { draftId: payload.draftId },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `تم حذف المسودة المحلية «${orig.title}» بنجاح.`,
      };
    }

    // -----------------------------------------------------------------------
    // 3. Prepare Seamless Screen 03 (/configurator) Handoff
    // -----------------------------------------------------------------------
    case "PREPARE_CONFIGURATOR_HANDOFF": {
      if (!permissions.canCreateOrder) {
        throw new PortalServiceError(
          "حسابك الحالي لا يملك صلاحية إنشاء طلبات جديدة مباشرة — يرجى التواصل مع الموزع المعتمد.",
          403
        );
      }

      if (payload.sourceType === "DRAFT" && payload.draftId) {
        const draft = await prisma.portalOrderDraft.findUnique({
          where: { draftId: payload.draftId },
        });
        if (!draft || draft.ownerAccountId !== userDef.accountId) {
          throw new PortalServiceError("المسودة المطلوبة خارج نطاق حسابك.", 403);
        }
        const cpqCode = draft.cpqDraftCode ?? draft.draftId;
        await syncPortalDraftToCpqDraft({
          ownerAccountId: userDef.accountId,
          ownerUserId: userDef.userId,
          draftCode: cpqCode,
          roleId: userDef.roleId,
          accountName: userDef.accountName,
          city: userDef.city,
          mobile: userDef.mobile,
          title: draft.title,
          config: draft.configurationJson as unknown as PortalDraftConfigDto,
        });
        await prisma.portalOrderDraft.update({
          where: { draftId: draft.draftId },
          data: { cpqDraftCode: cpqCode },
        });
        const workspace = await getPortalWorkspace({
          role: userDef.roleId,
          userId: userDef.userId,
        });
        return {
          workspace,
          messageAr: "تم تجهيز المسودة للفتح المباشر في معالج تكوين الأبواب.",
          meta: {
            targetUrl: `/configurator?draft=${encodeURIComponent(cpqCode)}&role=${userDef.roleId}&step=2`,
            cpqDraftCode: cpqCode,
          },
        };
      }

      if (payload.sourceType === "FINISH" && payload.finishCode) {
        const cpqCode = makeUniqueCode("DFT-CLR");
        const finishName =
          PORTAL_FINISH_VISUAL_PRESETS[payload.finishCode]?.nameAr ??
          payload.finishCode;
        await syncPortalDraftToCpqDraft({
          ownerAccountId: userDef.accountId,
          ownerUserId: userDef.userId,
          draftCode: cpqCode,
          roleId: userDef.roleId,
          accountName: userDef.accountName,
          city: userDef.city,
          mobile: userDef.mobile,
          title: `تصميم باب جديد — ${finishName}`,
          config: {
            modelCode: "FLAT",
            finishCode: payload.finishCode,
            widthMm: 900,
            heightMm: 2100,
            wallThicknessMm: 150,
            quantity: 1,
            lockType: "standard",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            hingeSide: "right",
            swingDirection: "push",
          },
        });
        const workspace = await getPortalWorkspace({
          role: userDef.roleId,
          userId: userDef.userId,
        });
        return {
          workspace,
          messageAr: `تم تجهيز معالج التصميم بلون «${finishName}».`,
          meta: {
            targetUrl: `/configurator?draft=${encodeURIComponent(cpqCode)}&role=${userDef.roleId}&step=2`,
            cpqDraftCode: cpqCode,
          },
        };
      }

      if (payload.sourceType === "CORRECTION" && payload.orderCode) {
        const ord = await getScopedPortalOrder({
          role: userDef.roleId,
          userId: userDef.userId,
          orderCode: payload.orderCode,
        });
        if (!ord.correctionDetails) {
          throw new PortalServiceError(
            "هذا الطلب ليس في حالة تصحيح ما قبل الاعتماد.",
            400
          );
        }
        if (ord.correctionDetails.isPostApproval) {
          throw new PortalServiceError(
            "الطلب معتمد مسبقاً — يجب استخدام مسار مراجعة ما بعد الاعتماد (ECM) بدلاً من تعديل مسودة.",
            400
          );
        }
        const cpqCode =
          ord.correctionDetails.targetDraftCode ?? `DFT-CORR-${ord.orderId}`;
        const existingDraft = await prisma.portalOrderDraft.findUnique({
          where: { draftId: cpqCode },
        });
        await syncPortalDraftToCpqDraft({
          ownerAccountId: userDef.accountId,
          ownerUserId: userDef.userId,
          draftCode: cpqCode,
          roleId: userDef.roleId,
          accountName: userDef.accountName,
          city: userDef.city,
          mobile: userDef.mobile,
          title: `استكمال تصحيح ${ord.orderId} — ${ord.projectName}`,
          config: (existingDraft?.configurationJson as unknown as PortalDraftConfigDto) ?? {
            modelCode: "LINE-H",
            finishCode: "natural_teak",
            widthMm: 1000,
            heightMm: 2200,
            wallThicknessMm: 235,
            quantity: ord.progress.totalDoors || 6,
            lockType: "standard",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            hingeSide: "right",
            swingDirection: "push",
          },
        });
        const workspace = await getPortalWorkspace({
          role: userDef.roleId,
          userId: userDef.userId,
        });
        return {
          workspace,
          messageAr: `تم تجهيز بيانات تصحيح الطلب ${ord.orderId} للانتقال إلى شاشة التكوين والمراجعة.`,
          meta: {
            configuratorUrl: `/configurator?draft=${encodeURIComponent(cpqCode)}&role=${userDef.roleId}&step=2`,
            orderReviewUrl: `/order-review?draft=${encodeURIComponent(cpqCode)}&role=${userDef.roleId}`,
            cpqDraftCode: cpqCode,
          },
        };
      }

      throw new PortalServiceError("معاملات فتح المعالج غير مكتملة.", 400);
    }

    // -----------------------------------------------------------------------
    // 4. Saved Door Templates (Save / Duplicate / Delete / Create Draft with Live Re-Validation!)
    // -----------------------------------------------------------------------
    case "SAVE_TEMPLATE": {
      if (!permissions.canManageTemplates) {
        throw new PortalServiceError(
          "ليس لديك صلاحية إدارة قوالب الأبواب المحفوظة.",
          403
        );
      }
      const cleanTitle = payload.title.trim();
      if (cleanTitle.length < 3) {
        throw new PortalServiceError(
          "يرجى إدخال اسم واضح للقالب (3 أحرف على الأقل).",
          400
        );
      }

      const wsBefore = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });

      const rawCatalog = await getPublishedCatalogForConsumers(false).catch(
        () => null
      );
      const publishedCatalog = rawCatalog
        ? buildPublishedCatalogRuntimeContext(rawCatalog)
        : null;
      const liveVal = validateSavedTemplateLive({
        config: payload.configuration,
        savedUnitPriceMinor: null,
        finishes: wsBefore.finishes,
        publishedCatalog,
        publishedRules: null,
      });

      const snapshot = {
        ...payload.configuration,
        savedUnitPriceMinor: liveVal.currentEstimatedUnitPriceMinor,
        savedCatalogVersion: wsBefore.catalogVersion,
      };

      if (payload.templateId) {
        const existing = await prisma.portalSavedTemplate.findUnique({
          where: { templateId: payload.templateId },
        });
        if (!existing || existing.ownerAccountId !== userDef.accountId) {
          throw new PortalServiceError("القالب المطلوب خارج نطاق حسابك.", 403);
        }
        await prisma.portalSavedTemplate.update({
          where: { templateId: payload.templateId },
          data: {
            title: cleanTitle,
            descriptionAr: payload.descriptionAr ?? existing.descriptionAr,
            configurationSnapshotJson:
              snapshot as unknown as Prisma.InputJsonValue,
            updatedAt: new Date(),
          },
        });
      } else {
        await prisma.portalSavedTemplate.create({
          data: {
            templateId: makeUniqueCode("TPL-PRT"),
            ownerAccountId: userDef.accountId,
            createdByUserId: userDef.userId,
            title: cleanTitle,
            descriptionAr: payload.descriptionAr ?? null,
            configurationSnapshotJson:
              snapshot as unknown as Prisma.InputJsonValue,
            historicallyUsedInOrder: false,
            source: "LIVE",
          },
        });
      }

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `تم حفظ قالب الباب «${cleanTitle}» في مكتبتك الشخصية.`,
      };
    }

    case "DUPLICATE_TEMPLATE": {
      if (!permissions.canManageTemplates) {
        throw new PortalServiceError("ليس لديك صلاحية نسخ القوالب.", 403);
      }
      const orig = await prisma.portalSavedTemplate.findUnique({
        where: { templateId: payload.templateId },
      });
      if (!orig || orig.ownerAccountId !== userDef.accountId) {
        throw new PortalServiceError("القالب المطلوب خارج نطاق حسابك.", 403);
      }
      const newId = makeUniqueCode("TPL-PRT");
      await prisma.portalSavedTemplate.create({
        data: {
          templateId: newId,
          ownerAccountId: userDef.accountId,
          createdByUserId: userDef.userId,
          title: `نسخة — ${orig.title}`,
          descriptionAr: orig.descriptionAr,
          configurationSnapshotJson:
            orig.configurationSnapshotJson as Prisma.InputJsonValue,
          historicallyUsedInOrder: false,
          source: "LIVE",
        },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `تم نسخ القالب الشخصي بنجاح (${newId}).`,
      };
    }

    case "DELETE_TEMPLATE": {
      if (!permissions.canManageTemplates) {
        throw new PortalServiceError("ليس لديك صلاحية حذف القوالب.", 403);
      }
      const orig = await prisma.portalSavedTemplate.findUnique({
        where: { templateId: payload.templateId },
      });
      if (!orig || orig.ownerAccountId !== userDef.accountId) {
        throw new PortalServiceError("القالب المطلوب خارج نطاق حسابك.", 403);
      }
      if (orig.historicallyUsedInOrder) {
        throw new PortalServiceError(
          "لا يمكن حذف هذا القالب لارتباطه بمرجع تاريخي معتمد في طلبات سابقة.",
          400
        );
      }
      await prisma.portalSavedTemplate.delete({
        where: { templateId: payload.templateId },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `تم حذف القالب «${orig.title}» من قائمتك.`,
      };
    }

    case "CREATE_DRAFT_FROM_TEMPLATE": {
      if (!permissions.canManageDrafts) {
        throw new PortalServiceError(
          "ليس لديك صلاحية إنشاء مسودة من القوالب.",
          403
        );
      }
      const wsCurrent = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      const tpl = wsCurrent.savedTemplates.find(
        (t) => t.templateId === payload.templateId
      );
      if (!tpl) {
        throw new PortalServiceError("القالب المطلوب غير متاح في حسابك.", 403);
      }

      const nextConfig: PortalDraftConfigDto = {
        ...tpl.configurationSnapshot,
        finishCode: payload.overrideFinishCode ?? tpl.configurationSnapshot.finishCode,
        quantity: Math.max(1, payload.quantity ?? tpl.configurationSnapshot.quantity ?? 1),
      };

      // Re-validate with the effective finish BEFORE allowing draft creation (Scenario 9!)
      const [rawCatalog, rawRules] = await Promise.all([
        getPublishedCatalogForConsumers(false).catch(() => null),
        getPublishedRulesForConsumers().catch(() => null),
      ]);
      const publishedCatalog = rawCatalog
        ? buildPublishedCatalogRuntimeContext(rawCatalog)
        : null;
      const publishedRules = rawRules
        ? buildPublishedRulesRuntimeContext(
            rawRules,
            buildCatalogRefLite(rawCatalog)
          )
        : null;

      const recheck = validateSavedTemplateLive({
        config: nextConfig,
        savedUnitPriceMinor: tpl.configurationSnapshot.savedUnitPriceMinor,
        finishes: wsCurrent.finishes,
        publishedCatalog,
        publishedRules,
      });

      if (recheck.hasBlockers) {
        throw new PortalServiceError(
          recheck.issues.find((i) => i.severity === "BLOCKER")?.messageAr ??
            "يحتوي القالب على خيارات لم تعد صالحة في القواعد المنشورة الحالية — يرجى اختيار بديل صالح أولاً.",
          400,
          "TEMPLATE_VALIDATION_BLOCKED",
          { validation: recheck }
        );
      }

      const newDraftId = makeUniqueCode("DFT-TPL");
      const draftTitle =
        payload.draftTitle?.trim() || `مسودة من قالب: ${tpl.title}`;

      await prisma.portalOrderDraft.create({
        data: {
          draftId: newDraftId,
          cpqDraftCode: newDraftId,
          ownerAccountId: userDef.accountId,
          createdByUserId: userDef.userId,
          title: draftTitle,
          projectHint: `مُنشأة من القالب ${tpl.templateId} وفق تسعير ${recheck.currentCatalogVersion}`,
          configurationJson: nextConfig as unknown as Prisma.InputJsonValue,
          status: "DRAFT",
          source: "LIVE",
        },
      });

      await syncPortalDraftToCpqDraft({
        ownerAccountId: userDef.accountId,
        ownerUserId: userDef.userId,
        draftCode: newDraftId,
        roleId: userDef.roleId,
        accountName: userDef.accountName,
        city: userDef.city,
        mobile: userDef.mobile,
        title: draftTitle,
        config: nextConfig,
      });

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `تم إنشاء مسودة تكوين جديدة (${newDraftId}) من القالب مع الاحتفاظ بالقالب الأصلي دون تحويلها إلى طلب معتمد.`,
        meta: {
          draftId: newDraftId,
          configuratorUrl: `/configurator?draft=${encodeURIComponent(newDraftId)}&role=${userDef.roleId}&step=2`,
        },
      };
    }

    // -----------------------------------------------------------------------
    // 5. Register Pending Payment (NEVER confirms, NEVER reduces unpaidBalance!)
    // -----------------------------------------------------------------------
    case "REGISTER_PAYMENT": {
      if (!permissions.canRegisterPayment) {
        throw new PortalServiceError(
          "حسابك ليس الجهة الملزمة بالسداد المباشر — يرجى مراجعة الموزع المعتمد.",
          403
        );
      }

      const wsCurrent = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      const targetOrder = wsCurrent.orders.find(
        (o) => o.orderId === payload.orderCode
      );
      if (!targetOrder) {
        throw new PortalServiceError(
          PORTAL_UNAUTHORIZED_ORDER_MESSAGE_AR,
          403
        );
      }
      if (!targetOrder.isCurrentAccountBillingParty) {
        throw new PortalServiceError(
          `الجهة الملزمة بسداد الطلب ${targetOrder.orderId} هي «${targetOrder.billingPartyName}» وليست الحساب الحالي.`,
          403
        );
      }

      if (payload.idempotencyKey) {
        const dupKey = await prisma.portalPaymentRecord.findUnique({
          where: { idempotencyKey: payload.idempotencyKey },
        });
        if (dupKey) {
          return {
            workspace: wsCurrent,
            messageAr: PORTAL_PAYMENT_RECORDED_SUCCESS_AR,
            meta: { paymentId: dupKey.paymentId, idempotentReplay: true },
          };
        }
      }

      const validation = validatePortalPaymentSubmission({
        orderCode: payload.orderCode,
        amountMinor: payload.amountMinor,
        method: payload.method,
        reference: payload.reference,
        paidAt: payload.paidAt,
        receiptFile: payload.receiptFile ?? null,
        existingPayments: wsCurrent.payments.map((p) => ({
          orderCode: p.orderCode,
          amountMinor: p.amountMinor,
          reference: p.reference,
          status: p.status,
        })),
      });

      if (!validation.valid) {
        throw new PortalServiceError(
          validation.errorAr ?? "بيانات الدفعة غير مكتملة.",
          400
        );
      }

      const paymentId = makeUniqueCode("PAY-PRT");
      const receiptMeta: PortalReceiptMetadataDto | null = payload.receiptFile
        ? {
            hasFile: true,
            fileName: payload.receiptFile.fileName,
            mimeType: payload.receiptFile.mimeType,
            sizeBytes: payload.receiptFile.sizeBytes,
            previewDataUrl: payload.receiptFile.previewDataUrl ?? null,
            uploadedAt: new Date().toISOString(),
            sessionOnlyNoticeAr:
              "الإيصال محفوظ لأغراض المراجعة في النموذج التجريبي ولا يُغني عن التحقق المالي.",
          }
        : null;

      await prisma.portalPaymentRecord.create({
        data: {
          paymentId,
          idempotencyKey: payload.idempotencyKey ?? null,
          orderCode: targetOrder.orderId,
          payerAccountId: userDef.accountId,
          payerName: userDef.accountName,
          submittedByUserId: userDef.userId,
          submittedByName: userDef.displayName,
          amountMinor: payload.amountMinor,
          method: payload.method,
          reference: payload.reference.trim(),
          paidAt: new Date(payload.paidAt),
          recordedAt: new Date(),
          status: "PENDING_CONFIRMATION", // STRICTLY pending!
          receiptMetadataJson: receiptMeta
            ? (receiptMeta as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          notesAr: payload.notesAr?.trim() || null,
          source: "LIVE",
        },
      });

      // Live cross-screen sync to Screen 15 Finance (strictly PENDING_CONFIRMATION, NEVER reduces unpaidBalance!)
      const financeSync = await syncPortalPaymentToFinance({
        portalPaymentId: paymentId,
        orderCode: targetOrder.orderId,
        payerAccountId: userDef.accountId,
        payerName: userDef.accountName,
        submittedByUserId: userDef.userId,
        submittedByName: userDef.displayName,
        submittedByRoleTitleAr: userDef.roleTitleAr,
        amountMinor: payload.amountMinor,
        method: payload.method,
        reference: payload.reference.trim(),
        paidAt: new Date(payload.paidAt),
        receiptMetadata: receiptMeta,
        notesAr: payload.notesAr?.trim() || null,
      });

      // Softly record in FactoryActivityLog for internal visibility without auto-confirming
      await prisma.factoryActivityLog
        .create({
          data: {
            eventType: "PORTAL_PAYMENT_SUBMITTED",
            titleAr: `تسجيل دفعة بانتظار التأكيد من البوابة (${paymentId})`,
            descriptionAr: `سجّل ${userDef.accountName} دفعة بمبلغ ${(payload.amountMinor / 100).toFixed(2)} ر.س على الطلب ${targetOrder.orderId} بمرجع ${payload.reference.trim()} — بانتظار تأكيد المالية.`,
            actorName: userDef.displayName,
            actorRole: userDef.roleTitleAr,
            orderCode: targetOrder.orderId,
          },
        })
        .catch(() => undefined);

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: PORTAL_PAYMENT_RECORDED_SUCCESS_AR,
        meta: { paymentId, syncedToFinance: financeSync.syncedToFinance },
      };
    }

    // -----------------------------------------------------------------------
    // 6. Support Tickets & Follow-up Replies (NEVER alters order/door production!)
    // -----------------------------------------------------------------------
    case "SUBMIT_SUPPORT_TICKET": {
      const wsCurrent = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      const targetOrder = wsCurrent.orders.find(
        (o) => o.orderId === payload.orderCode
      );
      if (!targetOrder) {
        throw new PortalServiceError(
          PORTAL_UNAUTHORIZED_ORDER_MESSAGE_AR,
          403
        );
      }

      const validation = validatePortalSupportTicketInput({
        orderCode: payload.orderCode,
        title: payload.title,
        description: payload.description,
        attachments: payload.attachments,
      });
      if (!validation.valid) {
        throw new PortalServiceError(
          validation.errorAr ?? "يرجى استكمال بيانات الملاحظة أو الشكوى.",
          400
        );
      }

      const ticketId = makeUniqueCode("TKT-2026");
      const now = new Date();
      const attachments: PortalSupportAttachmentDto[] = (
        payload.attachments ?? []
      ).map((att, idx) => ({
        attachmentId: `${ticketId}-ATT-${idx + 1}`,
        fileName: att.fileName,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        previewDataUrl: att.previewDataUrl ?? null,
        addedAt: now.toISOString(),
      }));

      const created = await prisma.portalSupportTicket.create({
        data: {
          ticketId,
          orderCode: targetOrder.orderId,
          ownerAccountId: userDef.accountId,
          submittedByUserId: userDef.userId,
          submittedByName: userDef.displayName,
          category: payload.category,
          title: payload.title.trim(),
          description: payload.description.trim(),
          contactPhone: payload.contactPhone?.trim() || userDef.mobile,
          attachmentsJson: attachments as unknown as Prisma.InputJsonValue,
          status: "NEW", // Strictly NEW — never auto-resolved, never mutates production!
          createdAt: now,
          updatedAt: now,
          source: "LIVE",
        },
      });

      await prisma.portalSupportMessage.create({
        data: {
          messageId: makeUniqueCode("MSG"),
          ticketRecordId: created.id,
          ticketId,
          authorId: userDef.userId,
          authorName: userDef.displayName,
          authorType: "USER",
          message: payload.description.trim(),
          isSimulatedStaffReply: false,
          source: "LIVE",
          createdAt: now,
        },
      });

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: PORTAL_TICKET_RECORDED_SUCCESS_AR,
        meta: { ticketId },
      };
    }

    case "ADD_TICKET_REPLY": {
      const cleanMsg = payload.message.trim();
      if (cleanMsg.length < 3) {
        throw new PortalServiceError(
          "يرجى كتابة نص الرد أو التوضيح (3 أحرف على الأقل).",
          400
        );
      }
      const ticket = await prisma.portalSupportTicket.findUnique({
        where: { ticketId: payload.ticketId },
      });
      if (!ticket || ticket.ownerAccountId !== userDef.accountId) {
        throw new PortalServiceError(
          "ليس لديك صلاحية الوصول إلى هذا البلاغ.",
          403
        );
      }
      if (ticket.status === "CLOSED") {
        throw new PortalServiceError(
          "هذا البلاغ مغلق حالياً ولا يمكن إضافة ردود جديدة عليه.",
          400
        );
      }

      const now = new Date();
      await prisma.$transaction([
        prisma.portalSupportMessage.create({
          data: {
            messageId: makeUniqueCode("MSG"),
            ticketRecordId: ticket.id,
            ticketId: ticket.ticketId,
            authorId: userDef.userId,
            authorName: userDef.displayName,
            authorType: "USER",
            message: cleanMsg,
            isSimulatedStaffReply: false,
            source: "LIVE",
            createdAt: now,
          },
        }),
        prisma.portalSupportTicket.update({
          where: { id: ticket.id },
          data: { updatedAt: now },
        }),
      ]);

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: "تمت إضافة ردك إلى سجل البلاغ مع حفظ جميع الرسائل السابقة.",
      };
    }

    // -----------------------------------------------------------------------
    // 7. Notifications Read State (NEVER executes correction or changes order!)
    // -----------------------------------------------------------------------
    case "MARK_NOTIFICATION_READ": {
      const notif = await prisma.portalNotification.findUnique({
        where: { notificationId: payload.notificationId },
      });
      if (
        !notif ||
        notif.recipientUserId !== userDef.userId ||
        notif.ownerAccountId !== userDef.accountId
      ) {
        throw new PortalServiceError("الإشعار غير متاح في حسابك.", 403);
      }
      if (!notif.readAt) {
        await prisma.portalNotification.update({
          where: { id: notif.id },
          data: { readAt: new Date() },
        });
      }
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: "تم تمييز الإشعار كمقروء (دون تنفيذ تلقائي لأي إجراء على الطلب).",
      };
    }

    case "MARK_ALL_NOTIFICATIONS_READ": {
      await prisma.portalNotification.updateMany({
        where: {
          recipientUserId: userDef.userId,
          ownerAccountId: userDef.accountId,
          readAt: null,
        },
        data: { readAt: new Date() },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: "تم تمييز جميع تنبيهاتك كمقروءة.",
      };
    }

    // -----------------------------------------------------------------------
    // 8. Scoped JSON Import with Validation & Non-Duplication (Scenario 24)
    // -----------------------------------------------------------------------
    case "IMPORT_PORTAL_JSON": {
      const wsCurrent = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      const validation = validatePortalImportJson({
        rawJson: payload.rawJson,
        activeAccountId: userDef.accountId,
        activeRole: userDef.roleId,
        visibleOrderIds: new Set(wsCurrent.orders.map((o) => o.orderId)),
        existingDraftIds: new Set(wsCurrent.drafts.map((d) => d.draftId)),
        existingTemplateIds: new Set(
          wsCurrent.savedTemplates.map((t) => t.templateId)
        ),
        existingPaymentIds: new Set(wsCurrent.payments.map((p) => p.paymentId)),
        existingTicketIds: new Set(
          wsCurrent.supportTickets.map((t) => t.ticketId)
        ),
      });

      if (!validation.valid || !validation.parsed) {
        throw new PortalServiceError(
          validation.errorAr ?? "تعذر التحقق من ملف الاستيراد.",
          400
        );
      }

      if (!payload.confirmApply) {
        return {
          workspace: wsCurrent,
          messageAr: "تم التحقق من سلامة الملف — يرجى تأكيد التطبيق للاستيراد دون تكرار.",
          meta: {
            previewOnly: true,
            summary: validation.summary,
            warningsAr: validation.warningsAr,
          },
        };
      }

      const parsed = validation.parsed;
      const existingDraftIds = new Set(wsCurrent.drafts.map((d) => d.draftId));
      const existingTemplateIds = new Set(
        wsCurrent.savedTemplates.map((t) => t.templateId)
      );
      const existingPaymentIds = new Set(
        wsCurrent.payments.map((p) => p.paymentId)
      );
      const existingTicketIds = new Set(
        wsCurrent.supportTickets.map((t) => t.ticketId)
      );
      const visibleOrderIds = new Set(wsCurrent.orders.map((o) => o.orderId));

      for (const d of parsed.drafts ?? []) {
        if (
          !d.draftId ||
          existingDraftIds.has(d.draftId) ||
          (d.ownerAccountId && d.ownerAccountId !== userDef.accountId)
        ) {
          continue;
        }
        await prisma.portalOrderDraft.create({
          data: {
            draftId: d.draftId,
            cpqDraftCode: d.cpqDraftCode ?? null,
            ownerAccountId: userDef.accountId,
            createdByUserId: userDef.userId,
            title: d.title,
            projectHint: d.projectHint ?? null,
            configurationJson: d.configuration as unknown as Prisma.InputJsonValue,
            status: d.status === "CORRECTION_DRAFT" ? "CORRECTION_DRAFT" : "DRAFT",
            source: "IMPORTED_JSON",
          },
        });
      }

      for (const t of parsed.savedTemplates ?? []) {
        if (!t.templateId || existingTemplateIds.has(t.templateId)) continue;
        await prisma.portalSavedTemplate.create({
          data: {
            templateId: t.templateId,
            ownerAccountId: userDef.accountId,
            createdByUserId: userDef.userId,
            title: t.title,
            descriptionAr: t.descriptionAr ?? null,
            configurationSnapshotJson:
              t.configurationSnapshot as unknown as Prisma.InputJsonValue,
            historicallyUsedInOrder: false,
            source: "IMPORTED_JSON",
          },
        });
      }

      for (const p of parsed.paymentSubmissions ?? []) {
        if (
          !p.paymentId ||
          existingPaymentIds.has(p.paymentId) ||
          !visibleOrderIds.has(p.orderCode)
        ) {
          continue;
        }
        await prisma.portalPaymentRecord.create({
          data: {
            paymentId: p.paymentId,
            orderCode: p.orderCode,
            payerAccountId: userDef.accountId,
            payerName: userDef.accountName,
            submittedByUserId: userDef.userId,
            submittedByName: userDef.displayName,
            amountMinor: p.amountMinor,
            method: p.method,
            reference: p.reference,
            paidAt: new Date(p.paidAt),
            recordedAt: new Date(p.recordedAt),
            status: "PENDING_CONFIRMATION", // Imported submissions never self-confirm!
            notesAr: p.notesAr ?? null,
            receiptMetadataJson: Prisma.JsonNull,
            source: "IMPORTED_JSON",
          },
        });
      }

      for (const tk of parsed.supportTickets ?? []) {
        if (
          !tk.ticketId ||
          existingTicketIds.has(tk.ticketId) ||
          !visibleOrderIds.has(tk.orderCode)
        ) {
          continue;
        }
        const created = await prisma.portalSupportTicket.create({
          data: {
            ticketId: tk.ticketId,
            orderCode: tk.orderCode,
            ownerAccountId: userDef.accountId,
            submittedByUserId: userDef.userId,
            submittedByName: userDef.displayName,
            category: tk.category,
            title: tk.title,
            description: tk.description,
            contactPhone: tk.contactPhone ?? null,
            attachmentsJson: [] as unknown as Prisma.InputJsonValue,
            status: tk.status,
            source: "IMPORTED_JSON",
          },
        });
        for (const msg of tk.messages ?? []) {
          await prisma.portalSupportMessage.create({
            data: {
              messageId: msg.messageId || makeUniqueCode("MSG-IMP"),
              ticketRecordId: created.id,
              ticketId: tk.ticketId,
              authorId: msg.authorId,
              authorName: msg.authorName,
              authorType: msg.authorType,
              message: msg.message,
              isSimulatedStaffReply: Boolean(msg.isSimulatedStaffReply),
              source: "IMPORTED_JSON",
              createdAt: new Date(msg.createdAt),
            },
          });
        }
      }

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `تم الاستيراد بنجاح دون تكرار: ${validation.summary.newDraftsCount} مسودة، ${validation.summary.newTemplatesCount} قالب، ${validation.summary.newPaymentsCount} دفعة، ${validation.summary.newTicketsCount} بلاغ.`,
        meta: {
          summary: validation.summary,
          warningsAr: validation.warningsAr,
        },
      };
    }

    // -----------------------------------------------------------------------
    // 9. DEMO SIMULATION CONTROLS (?demo=1 — Clearly Labeled Demo Tools!)
    // -----------------------------------------------------------------------
    case "DEMO_SIMULATE_ORDER_PROGRESS": {
      const ord = await prisma.portalOrderRecord.findUnique({
        where: { orderCode: payload.orderCode },
      });
      if (
        !ord ||
        !isOrderVisibleToAccount(
          {
            customerPartyId: ord.customerPartyId,
            distributorPartyId: ord.distributorPartyId,
            billingPartyId: ord.billingPartyId,
          },
          { accountId: userDef.accountId, accountType: userDef.accountType }
        )
      ) {
        throw new PortalServiceError("الطلب غير متاح لمحاكاة التقدم.", 403);
      }
      if (ord.orderCode === "ORD-2026-0042") {
        throw new PortalServiceError(
          "يُحافظ على الطلب المرجعي ORD-2026-0042 عند 7 من 12 باباً جاهزة؛ جرب محاكاة التقدم على الطلب ORD-2026-0074 أو ORD-2026-0071.",
          400
        );
      }
      const doors = (ord.doorUnitsJson as unknown as PortalDoorUnitDto[]) ?? [];
      const nextIdx = doors.findIndex(
        (d) => d.productionState !== "READY" && d.productionState !== "DELIVERED"
      );
      if (nextIdx < 0) {
        throw new PortalServiceError(
          "جميع أبواب هذا الطلب وصلت بالفعل إلى حالة الجاهزية.",
          400
        );
      }
      doors[nextIdx] = {
        ...doors[nextIdx]!,
        productionState: "READY",
        qualityState: "PASSED",
      };
      const prog = computePortalOrderProgress(doors);
      await prisma.portalOrderRecord.update({
        where: { id: ord.id },
        data: {
          doorUnitsJson: doors as unknown as Prisma.InputJsonValue,
          orderStatus: prog.isFullyReady ? "READY" : "IN_PRODUCTION",
          latestEventAt: new Date(),
        },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `[أداة عرض تجريبي] تم تحديث جاهزية باب واحد في ${ord.orderCode} لتصبح ${prog.readyDoors} من ${prog.totalDoors} (${prog.readinessPct}%).`,
      };
    }

    case "DEMO_SIMULATE_IMPORT_PAYMENT_CONFIRMATION": {
      const payment = await prisma.portalPaymentRecord.findUnique({
        where: { paymentId: payload.paymentId },
      });
      if (!payment || payment.payerAccountId !== userDef.accountId) {
        throw new PortalServiceError(
          "الدفعة غير متاحة في نطاق هذا الحساب.",
          403
        );
      }
      if (payment.status === "CONFIRMED") {
        throw new PortalServiceError(
          "هذه الدفعة مؤكدة بالفعل ولن يتم احتسابها مرتين.",
          409
        );
      }
      await prisma.portalPaymentRecord.update({
        where: { id: payment.id },
        data: {
          status: "CONFIRMED",
          confirmedAt: new Date(),
          confirmedBy: "مالية سنديان — قرار تأكيد تجريبي مستورد",
          confirmationReference: makeUniqueCode("FIN-SIM"),
        },
      });

      // Notify user of imported confirmation
      await prisma.portalNotification.create({
        data: {
          notificationId: makeUniqueCode("PNTF-SIM"),
          recipientUserId: userDef.userId,
          ownerAccountId: userDef.accountId,
          eventType: "payment.confirmed",
          orderCode: payment.orderCode,
          paymentId: payment.paymentId,
          titleAr: `تم تأكيد استلام الدفعة ${payment.paymentId}`,
          messageAr: `[محاكاة قرار مالي] تم تأكيد مبلغ ${(payment.amountMinor / 100).toFixed(2)} ر.س على الطلب ${payment.orderCode} وتحديث الرصيد غير المسدد.`,
          actionType: "OPEN_PAYMENTS",
          actionLabelAr: "عرض كشف الحساب",
          actionTarget: payment.paymentId,
          requiresAction: false,
          actionCompleted: false,
          isSimulated: true,
          source: "DEMO_TOOL",
        },
      });

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `[أداة عرض تجريبي] تم استيراد قرار تأكيد الدفعة ${payment.paymentId} وتحديث الرصيد المتبقي دون تكرار.`,
      };
    }

    case "DEMO_SIMULATE_TICKET_UPDATE": {
      const ticket = await prisma.portalSupportTicket.findUnique({
        where: { ticketId: payload.ticketId },
      });
      if (!ticket || ticket.ownerAccountId !== userDef.accountId) {
        throw new PortalServiceError("البلاغ غير موجود في نطاق حسابك.", 403);
      }
      const now = new Date();
      const staffMsg =
        payload.staffReplyAr?.trim() ||
        `[رد تجريبي من فريق سنديان] تم تحديث حالة البلاغ إلى «${PORTAL_SUPPORT_STATUS_META[payload.nextStatus].labelAr}» وجارٍ المتابعة.`;

      await prisma.$transaction([
        prisma.portalSupportTicket.update({
          where: { id: ticket.id },
          data: {
            status: payload.nextStatus,
            updatedAt: now, // Preserves original createdAt!
          },
        }),
        prisma.portalSupportMessage.create({
          data: {
            messageId: makeUniqueCode("MSG-SIM"),
            ticketRecordId: ticket.id,
            ticketId: ticket.ticketId,
            authorId: "STAFF-DEMO",
            authorName: "خدمة شركاء سنديان (محاكاة تجريبية)",
            authorType: "FACTORY_SUPPORT",
            message: staffMsg,
            isSimulatedStaffReply: true,
            source: "DEMO_TOOL",
            createdAt: now,
          },
        }),
        prisma.portalNotification.create({
          data: {
            notificationId: makeUniqueCode("PNTF-TKT"),
            recipientUserId: userDef.userId,
            ownerAccountId: userDef.accountId,
            eventType: "support.updated",
            orderCode: ticket.orderCode,
            ticketId: ticket.ticketId,
            titleAr: `تحديث حالة البلاغ ${ticket.ticketId} إلى «${PORTAL_SUPPORT_STATUS_META[payload.nextStatus].labelAr}»`,
            messageAr: staffMsg,
            actionType: "OPEN_TICKET",
            actionLabelAr: "فتح البلاغ",
            actionTarget: ticket.ticketId,
            requiresAction: false,
            actionCompleted: false,
            isSimulated: true,
            source: "DEMO_TOOL",
          },
        }),
      ]);

      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `[أداة عرض تجريبي] تم تحديث حالة البلاغ ${ticket.ticketId} مع الحفاظ على تاريخ الإنشاء الأصلي.`,
      };
    }

    case "DEMO_SIMULATE_NOTIFICATION": {
      const wsBefore = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      const sampleOrder = wsBefore.orders[0]?.orderId ?? "ORD-2026-0042";
      await prisma.portalNotification.create({
        data: {
          notificationId: makeUniqueCode("PNTF-DEMO"),
          recipientUserId: userDef.userId,
          ownerAccountId: userDef.accountId,
          eventType: "delivery.eta_updated",
          orderCode: sampleOrder,
          titleAr: `تحديث موعد متوقع للطلب ${sampleOrder} (تجريبي)`,
          messageAr:
            "[تنبيه عرض تجريبي] تم تحديث نافذة الجاهزية المتوقعة للطلب — هذا الإشعار للمحاكاة المحلية فقط.",
          actionType: "OPEN_ORDER",
          actionLabelAr: "عرض الطلب",
          actionTarget: sampleOrder,
          requiresAction: false,
          actionCompleted: false,
          isSimulated: true,
          source: "DEMO_TOOL",
        },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: "[أداة عرض تجريبي] تم إنشاء تنبيه تجريبي جديد في مركز الإشعارات.",
      };
    }

    case "DEMO_TOGGLE_FINISH_AVAILABILITY": {
      const wsBefore = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      const currentFinish = wsBefore.finishes.find(
        (f) => f.finishId === payload.finishId
      );
      const nextVal = !(currentFinish?.externallyAvailable === true);
      const row = await prisma.portalDemoOverride.findUnique({
        where: { id: "singleton" },
      });
      const map = {
        ...((row?.finishOverridesJson as Record<string, boolean> | null) ?? {}),
        [payload.finishId]: nextVal,
      };
      await prisma.portalDemoOverride.upsert({
        where: { id: "singleton" },
        update: { finishOverridesJson: map as Prisma.InputJsonValue },
        create: {
          id: "singleton",
          finishOverridesJson: map as Prisma.InputJsonValue,
        },
      });
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr: `[أداة عرض تجريبي] تم تبديل حالة التوفر الخارجي للون «${currentFinish?.nameAr ?? payload.finishId}» إلى «${nextVal ? "متوفر" : "غير متوفر حالياً"}» دون تعديل مخزون المصنع.`,
      };
    }

    case "DEMO_RESET_PORTAL": {
      await cleanupDemoLinkedFinancePayments();
      await seedPortalData(prisma, true);
      const workspace = await getPortalWorkspace({
        role: userDef.roleId,
        userId: userDef.userId,
        enforced: context?.enforced,
        sessionActor: context?.sessionActor,
      });
      return {
        workspace,
        messageAr:
          "تمت إعادة ضبط بيانات العرض التجريبي للبوابة بنجاح (مع الحفاظ على السجلات الحية في الشاشات التشغيلية).",
      };
    }
  }
}
