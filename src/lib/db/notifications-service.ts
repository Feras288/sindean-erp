import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { seedNotificationsData } from "../../../prisma/seed-notifications";
import {
  COMMS_ACTING_PERSONAS,
  COMMS_AUDIT_ACTION_LABELS,
  COMMS_EVENT_REGISTRY,
  FAILURE_SCENARIO_OPTIONS,
  HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR,
  SIMULATION_CHANNEL_BADGE_AR,
  SIMULATION_CHANNEL_BANNER_AR,
  SIMULATION_SUCCESS_RESULT_AR,
  TEMPLATE_VARIABLE_CATALOG,
  getCommsPermissionsForRole,
  resolveActingPersona,
} from "@/domain/notifications/config";
import {
  buildLogicalAttemptKey,
  computeNotificationsWorkspaceKpis,
  evaluateOrderEventEligibility,
  extractTemplateVariables,
  filterNotificationsForUser,
  maskContactForExport,
  resolveTemplateVariablesSafely,
  validateCommunicationsImportJson,
  validateWhatsAppTemplate,
} from "@/domain/notifications/engine";
import {
  NOTIFICATIONS_SCHEMA_VERSION,
  type ActingPersonaOption,
  type CommsAuditActionType,
  type CommsAuditEventDto,
  type CommsBusinessEventDto,
  type CommsEventType,
  type CommsMessageAttemptDto,
  type CommsNotificationPolicyDto,
  type CommsTemplateVersionDto,
  type CommsUserNotificationDto,
  type CommsWhatsappTemplateDto,
  type CommunicationsExportBundle,
  type DuplicatePolicyKey,
  type MessageAttemptModeKey,
  type MessageAttemptStatusKey,
  type MessageChannelKey,
  type NotificationActionStateKey,
  type NotificationCategoryKey,
  type NotificationSeverityKey,
  type NotificationsWorkspaceResponse,
  type RecipientTypeKey,
  type ResolvedPreviewResult,
  type RevisionSubEventType,
  type SampleOrderContextDto,
  type SimulationFailureScenarioKey,
  type TemplateStatusKey,
  type TemplateValidationResult,
  type TemplateValidationStatusKey,
  type TrackingLinkModeKey,
} from "@/domain/notifications/types";
import type { IamRoleKey } from "@/domain/users/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export class NotificationsServiceError extends Error {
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
    this.name = "NotificationsServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type NotificationsActionPayload =
  | {
      action: "MARK_READ";
      role?: IamRoleKey;
      userId?: string;
      notificationId: string;
    }
  | {
      action: "MARK_UNREAD";
      role?: IamRoleKey;
      userId?: string;
      notificationId: string;
    }
  | {
      action: "MARK_ALL_VISIBLE_READ";
      role?: IamRoleKey;
      userId?: string;
      notificationIds: string[];
    }
  | {
      action: "CREATE_TEMPLATE";
      role?: IamRoleKey;
      userId?: string;
      templateCode: string;
      nameAr: string;
      eventType: CommsEventType;
      revisionSubEvent?: RevisionSubEventType | null;
      descriptionAr: string;
      language?: "ar" | "en";
      recipientType: RecipientTypeKey;
      internalHeaderAr?: string | null;
      draftBody: string;
    }
  | {
      action: "SAVE_TEMPLATE_DRAFT";
      role?: IamRoleKey;
      userId?: string;
      templateId: string;
      nameAr: string;
      templateCode: string;
      eventType: CommsEventType;
      revisionSubEvent?: RevisionSubEventType | null;
      descriptionAr: string;
      language?: "ar" | "en";
      recipientType: RecipientTypeKey;
      internalHeaderAr?: string | null;
      draftBody: string;
    }
  | {
      action: "RESTORE_ACTIVE_TO_DRAFT";
      role?: IamRoleKey;
      userId?: string;
      templateId: string;
    }
  | {
      action: "ACTIVATE_TEMPLATE_VERSION";
      role?: IamRoleKey;
      userId?: string;
      templateId: string;
      changeNoteAr?: string | null;
    }
  | {
      action: "ARCHIVE_TEMPLATE";
      role?: IamRoleKey;
      userId?: string;
      templateId: string;
    }
  | {
      action: "TEST_TEMPLATE";
      role?: IamRoleKey;
      userId?: string;
      templateId: string;
      bodyOverride?: string;
      orderCode: string;
      trackingLinkMode?: TrackingLinkModeKey;
    }
  | {
      action: "SIMULATE_SEND";
      role?: IamRoleKey;
      userId?: string;
      templateId: string;
      orderCode: string;
      eventId?: string | null;
      trackingLinkMode?: TrackingLinkModeKey;
      failureScenario?: SimulationFailureScenarioKey;
      useDraftBody?: boolean;
    }
  | {
      action: "RETRY_ATTEMPT";
      role?: IamRoleKey;
      userId?: string;
      previousAttemptId: string;
      retryReasonAr: string;
      failureScenario?: SimulationFailureScenarioKey;
    }
  | {
      action: "UPDATE_EVENT_POLICY";
      role?: IamRoleKey;
      userId?: string;
      eventType: CommsEventType;
      internalEnabled: boolean;
      internalTargetRoles: IamRoleKey[];
      whatsappEnabled: boolean;
      whatsappTemplateId?: string | null;
      defaultRecipientType: RecipientTypeKey;
      requireHumanReview: boolean;
      isSensitive: boolean;
      duplicatePolicy: DuplicatePolicyKey;
    }
  | {
      action: "DEMO_TRIGGER_EVENT";
      role?: IamRoleKey;
      userId?: string;
      demoKind:
        | "GENERIC_NOTIFICATION"
        | "SIMULATED_APPROVAL"
        | "SIMULATED_CORRECTION"
        | "SIMULATED_READY_ELIGIBLE";
    }
  | {
      action: "EXPORT_JSON";
      role?: IamRoleKey;
      userId?: string;
      scope?: "FULL" | "TEMPLATES_ONLY" | "USER_NOTIFICATIONS" | "FILTERED_ATTEMPTS";
      attemptIds?: string[];
    }
  | {
      action: "IMPORT_JSON";
      role?: IamRoleKey;
      userId?: string;
      rawJsonText: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      role?: IamRoleKey;
      userId?: string;
    };

export interface NotificationsActionResult {
  workspace: NotificationsWorkspaceResponse;
  messageAr: string;
  testResult?: ResolvedPreviewResult;
  createdAttempt?: CommsMessageAttemptDto;
  duplicateAttempt?: CommsMessageAttemptDto;
  exportBundle?: CommunicationsExportBundle;
  importSummary?: {
    importedTemplates: number;
    importedVersions: number;
    importedNotifications: number;
    importedAttempts: number;
    skippedDuplicates: number;
    warnings: string[];
  };
}

let seedPromise: Promise<void> | null = null;

async function ensureNotificationsSeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (!seedPromise) {
    seedPromise = seedNotificationsData(prisma, false).catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

function makeCode(prefix: string): string {
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase().slice(-5)}-${rand}`;
}

function buildOrderStatusLabelAr(status: string): string {
  const map: Record<string, string> = {
    DRAFT: "مسودة",
    SUBMITTED: "مرسل للمراجعة",
    IN_REVIEW: "قيد المراجعة",
    CORRECTION_REQUIRED: "مطلوب تصحيح",
    AWAITING_APPROVAL: "بانتظار الاعتماد",
    APPROVED: "معتمد",
    IN_PRODUCTION: "قيد الإنتاج",
    READY: "جاهز",
    DELIVERED: "تم التسليم",
    REJECTED: "مرفوض",
    CANCELLED: "ملغى",
  };
  return map[status] ?? status;
}

/**
 * Builds rich, coherent sample orders synchronized with live PostgreSQL data
 * from Screens 05, 08, 15, and 16 while guaranteeing all 7+ mandatory test scenarios.
 */
async function loadSynchronizedSampleOrders(): Promise<SampleOrderContextDto[]> {
  const now = new Date();
  const daysAgoIso = (d: number) =>
    new Date(now.getTime() - d * 86_400_000).toISOString();

  // Read live finance & delivery records when present so numbers never drift!
  const [liveFinanceAccounts, liveDeliveries] = await Promise.all([
    prisma.financeOrderAccount
      .findMany({
        where: {
          orderCode: {
            in: [
              "ORD-2026-0042",
              "ORD-2026-0058",
              "ORD-2026-0059",
              "ORD-2026-0063",
              "ORD-2026-0070",
            ],
          },
        },
      })
      .catch(() => []),
    prisma.deliveryPermitRecord
      .findMany({
        where: { orderCode: { in: ["ORD-2026-0070", "ORD-2026-0063"] } },
      })
      .catch(() => []),
  ]);

  const finMap = new Map(liveFinanceAccounts.map((a) => [a.orderCode, a]));
  const delMap = new Map(liveDeliveries.map((d) => [d.orderCode, d]));

  const fin42 = finMap.get("ORD-2026-0042");
  const fin58 = finMap.get("ORD-2026-0058");
  const del70 = delMap.get("ORD-2026-0070");

  return [
    // 1. Canonical Reference Order: ORD-2026-0042 (12 doors, 7 ready -> NOT fully ready! Scenario 19)
    {
      orderCode: "ORD-2026-0042",
      customerName: fin42?.customerName ?? "مؤسسة الريان للمقاولات",
      customerPartyId: "BP-CUST-RAYYAN",
      distributorName: fin42?.distributorName ?? "معرض الأبواب الحديثة — جدة",
      distributorPartyId: "BP-DIST-MODERN",
      salesRepName: fin42?.salesRepName ?? "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "IN_PRODUCTION",
      orderStatusLabelAr: "قيد الإنتاج",
      totalDoors: 12,
      readyDoors: 7,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 2602450, // 26,024.50 SAR
      confirmedPaidHalala: 1000000, // 10,000.00 SAR
      pendingPaidHalala: 500000, // 5,000.00 SAR pending (NEVER subtracted from unpaid!)
      unpaidBalanceHalala: 1602450, // 16,024.50 SAR
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: true,
      trackingPreviewToken: "DEMO-TRK-0042",
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: "R02",
      revisionStatus: "APPROVED",
      revisionStatusLabelAr: "معتمدة",
      revisionSummaryAr: "تعديل عرض LN-02 وترقية أقفال خدمة شاقة LN-03 (SPEC-V2)",
      nextAvailableRevisionCode: "R03", // R01 & R02 already exist -> next is R03!
      recipientMaskedContact: "+9665****30 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "مؤسسة الريان للمقاولات (عميل مرجعي)",
      scenarioHintAr:
        "الطلب المرجعي: 7 من 12 باباً جاهزاً فقط (5 غير جاهزة) · رصيد متبقٍ 16,024.50 ر.س · المراجعة التالية R03.",
      isCanonicalReference: true,
    },
    // 2. Submitted Order (order.submitted)
    {
      orderCode: "ORD-2026-0051",
      customerName: "شركة المدار للتعمير",
      customerPartyId: "BP-CUST-MADAR",
      distributorName: null,
      distributorPartyId: null,
      salesRepName: "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "SUBMITTED",
      orderStatusLabelAr: "مرسل للمراجعة",
      totalDoors: 6,
      readyDoors: 0,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 1185000,
      confirmedPaidHalala: 0,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 1185000,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: false,
      trackingPreviewToken: null,
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: null,
      revisionStatus: "NONE",
      revisionStatusLabelAr: null,
      revisionSummaryAr: null,
      nextAvailableRevisionCode: null,
      recipientMaskedContact: "+9665****61 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "شركة المدار للتعمير",
      scenarioHintAr: "طلب مرسل للمراجعة — مثالي لاختبار قالب «مرسل».",
    },
    // 3. Correction Requested Order (order.correction_requested)
    {
      orderCode: "ORD-2026-0053",
      customerName: "مؤسسة روافد البناء",
      customerPartyId: "BP-CUST-RAWAFED",
      distributorName: null,
      distributorPartyId: null,
      salesRepName: "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "CORRECTION_REQUIRED",
      orderStatusLabelAr: "مطلوب تصحيح",
      totalDoors: 10,
      readyDoors: 0,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 1940000,
      confirmedPaidHalala: 0,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 1940000,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: false,
      trackingPreviewToken: null,
      correctionReasonAr:
        "تأكيد سماكة الجدار 180 مم وتحديد اتجاه فتح باب المدخل الرئيسي",
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: null,
      revisionStatus: "NONE",
      revisionStatusLabelAr: null,
      revisionSummaryAr: null,
      nextAvailableRevisionCode: null,
      recipientMaskedContact: "+9665****04 (مندوب المبيعات)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "خالد العتيبي (مندوب المبيعات المكلف بالتصحيح)",
      scenarioHintAr: "طلب يحتاج إلى تصحيح — مثالي لاختبار قالب «مطلوب تصحيح».",
    },
    // 4. Awaiting Approval Order
    {
      orderCode: "ORD-2026-0046",
      customerName: "مجموعة دار العمران العقارية",
      customerPartyId: "BP-CUST-OMRAN",
      distributorName: "معرض نجد للديكور والأبواب — الرياض",
      distributorPartyId: "BP-DIST-NAJD",
      salesRepName: "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "AWAITING_APPROVAL",
      orderStatusLabelAr: "بانتظار الاعتماد",
      totalDoors: 8,
      readyDoors: 0,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 1702000,
      confirmedPaidHalala: 0,
      pendingPaidHalala: 600000,
      unpaidBalanceHalala: 1702000,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: false,
      trackingPreviewToken: null,
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: null,
      revisionStatus: "NONE",
      revisionStatusLabelAr: null,
      revisionSummaryAr: null,
      nextAvailableRevisionCode: null,
      recipientMaskedContact: "+9665****00 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "مجموعة دار العمران العقارية",
      scenarioHintAr: "طلب بانتظار اعتماد مدير المصنع (لم يُعتمد بعد).",
    },
    // 5. Approved Order WITHOUT Public Tracking Link (Scenario 11!)
    {
      orderCode: "ORD-2026-0062",
      customerName: "شركة إعمار الواحة للتطوير",
      customerPartyId: "BP-CUST-WAHA",
      distributorName: null,
      distributorPartyId: null,
      salesRepName: "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "APPROVED",
      orderStatusLabelAr: "معتمد",
      totalDoors: 10,
      readyDoors: 0,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 2150000,
      confirmedPaidHalala: 860000,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 1290000,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: false, // Explicitly tests Scenario 11!
      trackingPreviewToken: null,
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: null,
      revisionStatus: "NONE",
      revisionStatusLabelAr: null,
      revisionSummaryAr: null,
      nextAvailableRevisionCode: "R01",
      recipientMaskedContact: "+9665****72 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "شركة إعمار الواحة للتطوير",
      scenarioHintAr:
        "طلب معتمد بدون رابط تتبع عام مفعل — يختبر قالب «معتمد» وسيناريو غياب رابط التتبع.",
    },
    // 6. Commercially Rejected Order (order.rejected)
    {
      orderCode: "ORD-2026-0055",
      customerName: "مؤسسة سماء الشرق للمقاولات",
      customerPartyId: "BP-CUST-SHARQ",
      distributorName: null,
      distributorPartyId: null,
      salesRepName: "سعد القحطاني",
      salesRepId: "USR-SR-003",
      orderStatus: "REJECTED",
      orderStatusLabelAr: "مرفوض",
      totalDoors: 5,
      readyDoors: 0,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 980000,
      confirmedPaidHalala: 0,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 0,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: false,
      trackingPreviewToken: null,
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr:
        "تعذر استكمال المتطلبات الفنية للمقاسات غير القياسية في الصيغة الحالية للطلب",
      commercialRejectionReasonInternalAr:
        "ملاحظة إدارية داخلية محجوبة: مخالفة سياسة الحد الائتماني وتعارض أبعاد مكبس التلبيس",
      revisionCode: null,
      revisionStatus: "NONE",
      revisionStatusLabelAr: null,
      revisionSummaryAr: null,
      nextAvailableRevisionCode: null,
      recipientMaskedContact: "+9665****55 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "مؤسسة سماء الشرق للمقاولات",
      scenarioHintAr:
        "طلب مرفوض تجارياً — مثالي لقالب «مرفوض» مع إخفاء الملاحظة الإدارية الداخلية.",
    },
    // 7. 100% Ready & UNPAID Order (Scenario 20!)
    {
      orderCode: "ORD-2026-0058",
      customerName: fin58?.customerName ?? "شركة الأفق للمشاريع السكنية",
      customerPartyId: "BP-CUST-OFOQ",
      distributorName: null,
      distributorPartyId: null,
      salesRepName: "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "READY",
      orderStatusLabelAr: "جاهز (بانتظار السداد للتسليم)",
      totalDoors: 8,
      readyDoors: 8,
      allDoorsReady: true,
      allQcPassed: true,
      grandTotalHalala: 1500000,
      confirmedPaidHalala: 1200000,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 300000, // Exact 3,000.00 SAR unpaid!
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: daysAgoIso(3),
      trackingLinkAvailable: true,
      trackingPreviewToken: "DEMO-TRK-0058",
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: "R01",
      revisionStatus: "APPROVED",
      revisionStatusLabelAr: "معتمدة",
      revisionSummaryAr: "تثبيت خط الأساس الفني للطلب",
      nextAvailableRevisionCode: "R02",
      recipientMaskedContact: "+9665****90 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "شركة الأفق للمشاريع السكنية",
      scenarioHintAr:
        "جاهز بالكامل (8/8 أبواب) وعليه رصيد متبقٍ 3,000.00 ر.س — يختبر فصل الجاهزية عن السماح بالتسليم.",
    },
    // 8. 100% Ready & Fully Paid Order
    {
      orderCode: "ORD-2026-0063",
      customerName: "شركة دار المعمار للتطوير",
      customerPartyId: "BP-CUST-DAR",
      distributorName: null,
      distributorPartyId: null,
      salesRepName: "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "READY",
      orderStatusLabelAr: "جاهز ومؤهل للتسليم",
      totalDoors: 6,
      readyDoors: 6,
      allDoorsReady: true,
      allQcPassed: true,
      grandTotalHalala: 1280000,
      confirmedPaidHalala: 1280000,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 0,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: daysAgoIso(1),
      trackingLinkAvailable: true,
      trackingPreviewToken: "DEMO-TRK-0063",
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: "R01",
      revisionStatus: "APPROVED",
      revisionStatusLabelAr: "معتمدة",
      revisionSummaryAr: "المواصفات الأساسية المعتمدة",
      nextAvailableRevisionCode: "R02",
      recipientMaskedContact: "+9665****88 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "شركة دار المعمار للتطوير",
      scenarioHintAr:
        "جاهز بالكامل (6/6 أبواب) ومسدد بالكامل (0.00 ر.س متبقٍ) — لم يُسلّم ميدانياً بعد.",
    },
    // 9. Documented Delivered Order (Scenario 21!)
    {
      orderCode: "ORD-2026-0070",
      customerName: del70?.customerName ?? "مجمع الياسمين السكني",
      customerPartyId: "BP-CUST-YASMEEN",
      distributorName: del70?.distributorName ?? "معرض الأبواب الحديثة — جدة",
      distributorPartyId: "BP-DIST-MODERN",
      salesRepName: "سعد القحطاني",
      salesRepId: "USR-SR-003",
      orderStatus: "DELIVERED",
      orderStatusLabelAr: "تم التسليم",
      totalDoors: 3,
      readyDoors: 3,
      allDoorsReady: true,
      allQcPassed: true,
      grandTotalHalala: 765000,
      confirmedPaidHalala: 765000,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 0,
      hasDocumentedDeliveryEvent: true,
      deliveredAt: del70?.deliveredAt?.toISOString() ?? daysAgoIso(1),
      readyCompletedAt: daysAgoIso(3),
      trackingLinkAvailable: true,
      trackingPreviewToken: "DEMO-TRK-0070",
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: "R01",
      revisionStatus: "APPROVED",
      revisionStatusLabelAr: "معتمدة",
      revisionSummaryAr: "المواصفات المعتمدة النهائية",
      nextAvailableRevisionCode: "R02",
      recipientMaskedContact: "+9665****40 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "معرض الأبواب الحديثة — جدة (مستلم موثق)",
      scenarioHintAr:
        "طلب له واقعة تسليم ميداني موثقة بتوقيع POD — مثالي لقالب «تم التسليم».",
    },
    // 10. Pending Revision R01 Order (Section 37!)
    {
      orderCode: "ORD-2026-0064",
      customerName: "مشاريع النخيل العقارية",
      customerPartyId: "BP-CUST-NAKHEEL",
      distributorName: null,
      distributorPartyId: null,
      salesRepName: "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "IN_PRODUCTION",
      orderStatusLabelAr: "قيد الإنتاج",
      totalDoors: 9,
      readyDoors: 2,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 1890000,
      confirmedPaidHalala: 900000,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 990000,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: true,
      trackingPreviewToken: "DEMO-TRK-0064",
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: "R01",
      revisionStatus: "AWAITING_APPROVAL",
      revisionStatusLabelAr: "بانتظار الموافقة",
      revisionSummaryAr: "تعديل لون التشطيب من بلوط فاتح إلى جوز داكن على 3 أبواب",
      nextAvailableRevisionCode: "R02",
      recipientMaskedContact: "+9665****41 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "مشاريع النخيل العقارية",
      scenarioHintAr:
        "طلب لديه مراجعة R01 معلقة بانتظار الموافقة — يمنع إرسالها كأنها معتمدة!",
    },
    // 11. Approved Revision R02 Order (Scenario 22!)
    {
      orderCode: "ORD-2026-0065",
      customerName: "شركة السراة للمباني الحديثة",
      customerPartyId: "BP-CUST-SARAH",
      distributorName: "معرض الأبواب الحديثة — جدة",
      distributorPartyId: "BP-DIST-MODERN",
      salesRepName: "خالد العتيبي",
      salesRepId: "USR-SR-001",
      orderStatus: "IN_PRODUCTION",
      orderStatusLabelAr: "قيد الإنتاج",
      totalDoors: 11,
      readyDoors: 4,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 2395000,
      confirmedPaidHalala: 1100000,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 1295000,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: true,
      trackingPreviewToken: "DEMO-TRK-0065",
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: "R02",
      revisionStatus: "APPROVED",
      revisionStatusLabelAr: "معتمدة",
      revisionSummaryAr:
        "ترقية أقفال 4 أبواب إلى أقفال خدمة شاقة مع فرق سعري معتمد +1,150 ر.س",
      nextAvailableRevisionCode: "R03",
      recipientMaskedContact: "+9665****40 (تجريبي)",
      hasRecipientPhone: true,
      recipientContactLabelAr: "معرض الأبواب الحديثة — جدة",
      scenarioHintAr: "طلب لديه مراجعة R02 معتمدة — مثالي لقالب «مراجعة».",
    },
    // 12. Missing Recipient Phone Order (Tests Failure Scenario!)
    {
      orderCode: "ORD-2026-0059",
      customerName: "مؤسسة النخبة للتشطيبات",
      customerPartyId: "BP-CUST-NOKHBA",
      distributorName: null,
      distributorPartyId: null,
      salesRepName: "سعد القحطاني",
      salesRepId: "USR-SR-003",
      orderStatus: "IN_PRODUCTION",
      orderStatusLabelAr: buildOrderStatusLabelAr("IN_PRODUCTION"),
      totalDoors: 10,
      readyDoors: 4,
      allDoorsReady: false,
      allQcPassed: false,
      grandTotalHalala: 2000000,
      confirmedPaidHalala: 800000,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 1200000,
      hasDocumentedDeliveryEvent: false,
      deliveredAt: null,
      readyCompletedAt: null,
      trackingLinkAvailable: false,
      trackingPreviewToken: null,
      correctionReasonAr: null,
      commercialRejectionReasonExternalAr: null,
      commercialRejectionReasonInternalAr: null,
      revisionCode: "R01",
      revisionStatus: "APPROVED",
      revisionStatusLabelAr: "معتمدة",
      revisionSummaryAr: "المواصفات الأساسية للطلب",
      nextAvailableRevisionCode: "R02",
      recipientMaskedContact: null,
      hasRecipientPhone: false, // Missing phone!
      recipientContactLabelAr: "مؤسسة النخبة للتشطيبات (لا يوجد رقم مسجل)",
      scenarioHintAr:
        "جهة تجارية بدون رقم واتساب مسجل — يختبر فشل «لا يوجد رقم مستلم».",
    },
  ];
}

function mapTemplateRowToDto(
  row: Prisma.CommsWhatsappTemplateGetPayload<{ include: { versions: true } }>,
  allTemplatesMinimal: Array<{
    templateId: string;
    templateCode: string;
    eventType: CommsEventType;
    revisionSubEvent?: RevisionSubEventType | null;
    recipientType: RecipientTypeKey;
    status: string;
  }>
): CommsWhatsappTemplateDto {
  const sortedVersions = [...row.versions].sort(
    (a, b) => b.versionNumber - a.versionNumber
  );

  const activeVer = sortedVersions.find(
    (v) => v.versionId === row.activeVersionId
  );

  const versions: CommsTemplateVersionDto[] = sortedVersions.map((v) => {
    const valSummary = v.validationSummaryJson as unknown as TemplateValidationResult;
    return {
      versionId: v.versionId,
      templateId: v.templateId,
      versionNumber: v.versionNumber,
      body: v.body,
      variables: Array.isArray(v.variablesJson)
        ? (v.variablesJson as string[])
        : extractTemplateVariables(v.body),
      validationStatus: v.validationStatus as TemplateValidationStatusKey,
      validationSummary: valSummary,
      createdBy: v.createdBy,
      createdByRole: v.createdByRole as IamRoleKey,
      changeNoteAr: v.changeNoteAr,
      createdAt: v.createdAt.toISOString(),
      activatedAt: v.activatedAt ? v.activatedAt.toISOString() : null,
      isActive: v.versionId === row.activeVersionId,
      source: v.source as "SEEDED" | "LIVE" | "IMPORTED_JSON",
    };
  });

  const validation = validateWhatsAppTemplate({
    templateId: row.templateId,
    templateCode: row.templateCode,
    nameAr: row.nameAr,
    eventType: row.eventType as CommsEventType,
    revisionSubEvent: (row.revisionSubEvent as RevisionSubEventType | null) ?? null,
    recipientType: row.recipientType as RecipientTypeKey,
    body: row.draftBody,
    status: row.status,
    existingTemplates: allTemplatesMinimal,
  });

  return {
    templateId: row.templateId,
    templateCode: row.templateCode,
    nameAr: row.nameAr,
    eventType: row.eventType as CommsEventType,
    revisionSubEvent: (row.revisionSubEvent as RevisionSubEventType | null) ?? null,
    descriptionAr: row.descriptionAr,
    language: (row.language === "en" ? "en" : "ar") as "ar" | "en",
    recipientType: row.recipientType as RecipientTypeKey,
    internalHeaderAr: row.internalHeaderAr,
    status: row.status as TemplateStatusKey,
    activeVersionId: row.activeVersionId,
    activeVersionNumber: activeVer?.versionNumber ?? 0,
    activeBody: activeVer?.body ?? null,
    draftBody: row.draftBody,
    draftUpdatedAt: row.draftUpdatedAt.toISOString(),
    draftUpdatedBy: row.draftUpdatedBy,
    isDirtyDraft: row.isDirtyDraft,
    validation,
    versions,
    source: row.source as "SEEDED" | "LIVE" | "IMPORTED_JSON",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapAttemptRowToDto(
  row: Prisma.CommsMessageAttemptGetPayload<object>
): CommsMessageAttemptDto {
  return {
    attemptId: row.attemptId,
    idempotencyLogicalKey: row.idempotencyLogicalKey,
    eventId: row.eventId,
    eventType: row.eventType as CommsEventType,
    templateId: row.templateId,
    templateCode: row.templateCode,
    templateNameAr: row.templateNameAr,
    templateVersionId: row.templateVersionId,
    recipientRef: row.recipientRef,
    recipientNameAr: row.recipientNameAr,
    recipientMaskedContact: row.recipientMaskedContact,
    recipientType: row.recipientType as RecipientTypeKey,
    linkedDistributorId: row.linkedDistributorId,
    linkedCustomerId: row.linkedCustomerId,
    orderCode: row.orderCode,
    renderedMessage: row.renderedMessage,
    channel: row.channel as MessageChannelKey,
    mode: row.mode as MessageAttemptModeKey,
    status: row.status as MessageAttemptStatusKey,
    failureReasonCode: row.failureReasonCode,
    failureReasonAr: row.failureReasonAr,
    resultSourceAr: row.resultSourceAr,
    initiatedById: row.initiatedById,
    initiatedByName: row.initiatedByName,
    initiatedByRole: row.initiatedByRole as IamRoleKey,
    previousAttemptId: row.previousAttemptId,
    retryReasonAr: row.retryReasonAr,
    isHistoricalExample: row.isHistoricalExample,
    attemptedAt: row.attemptedAt.toISOString(),
    source: row.source as "SEEDED" | "LIVE" | "IMPORTED_JSON",
  };
}

/**
 * Loads the server-scoped Notifications & WhatsApp Studio Workspace.
 * Enforces STRICT server-side RBAC & per-user/distributor data isolation!
 */
export async function getNotificationsWorkspace(
  role?: string | null,
  userId?: string | null
): Promise<NotificationsWorkspaceResponse> {
  await ensureNotificationsSeeded();

  const actingUser: ActingPersonaOption = resolveActingPersona(role, userId);
  const permissions = getCommsPermissionsForRole(actingUser.roleId);

  const [
    allNotifRows,
    templateRows,
    policyRows,
    attemptRows,
    eventRows,
    auditRows,
    sampleOrders,
  ] = await Promise.all([
    prisma.commsUserNotification.findMany({
      where: { recipientUserId: actingUser.userId },
      orderBy: { createdAt: "desc" },
    }),
    permissions.canManageTemplates || permissions.canViewDeliveryLog
      ? prisma.commsWhatsappTemplate.findMany({
          include: { versions: true },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
    permissions.canManageTemplates || permissions.canEditPolicies
      ? prisma.commsNotificationPolicy.findMany({
          orderBy: { eventType: "asc" },
        })
      : Promise.resolve([]),
    permissions.canViewDeliveryLog
      ? prisma.commsMessageAttempt.findMany({
          orderBy: { attemptedAt: "desc" },
        })
      : Promise.resolve([]),
    prisma.commsBusinessEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: 60,
    }),
    permissions.canViewAuditLog
      ? prisma.commsAuditEvent.findMany({
          orderBy: { occurredAt: "desc" },
          take: 120,
        })
      : Promise.resolve([]),
    permissions.canManageTemplates || permissions.canViewDeliveryLog
      ? loadSynchronizedSampleOrders()
      : Promise.resolve([]),
  ]);

  const rawNotifications: CommsUserNotificationDto[] = allNotifRows.map((n) => ({
    notificationId: n.notificationId,
    eventId: n.eventId,
    eventType: n.eventType as CommsEventType,
    recipientUserId: n.recipientUserId,
    recipientRole: n.recipientRole as IamRoleKey,
    linkedDistributorId: n.linkedDistributorId,
    linkedCustomerId: n.linkedCustomerId,
    salesScopeId: n.salesScopeId,
    stationScopeCode: n.stationScopeCode,
    category: n.category as NotificationCategoryKey,
    severity: n.severity as NotificationSeverityKey,
    titleAr: n.titleAr,
    messageAr: n.messageAr,
    orderCode: n.orderCode,
    doorCode: n.doorCode,
    revisionCode: n.revisionCode,
    sourceLabelAr: n.sourceLabelAr,
    actionType: n.actionType,
    actionLabelAr: n.actionLabelAr,
    actionTarget: n.actionTarget,
    requiresAction: n.requiresAction,
    actionState: n.actionState as NotificationActionStateKey,
    isSimulated: n.isSimulated,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
    source: n.source as "SEEDED" | "LIVE" | "IMPORTED_JSON",
  }));

  // Double-check strict user & commercial scope isolation on server
  const scopedNotifications = filterNotificationsForUser(
    rawNotifications,
    actingUser
  );

  const minimalTemplates = templateRows.map((t) => ({
    templateId: t.templateId,
    templateCode: t.templateCode,
    eventType: t.eventType as CommsEventType,
    revisionSubEvent: (t.revisionSubEvent as RevisionSubEventType | null) ?? null,
    recipientType: t.recipientType as RecipientTypeKey,
    status: t.status,
  }));

  const templates: CommsWhatsappTemplateDto[] = permissions.canManageTemplates
    ? templateRows.map((t) => mapTemplateRowToDto(t, minimalTemplates))
    : [];

  const policies: CommsNotificationPolicyDto[] = permissions.canEditPolicies
    ? policyRows.map((p) => ({
        eventType: p.eventType as CommsEventType,
        internalEnabled: p.internalEnabled,
        internalTargetRoles: Array.isArray(p.internalTargetRolesJson)
          ? (p.internalTargetRolesJson as IamRoleKey[])
          : [],
        whatsappEnabled: p.whatsappEnabled,
        whatsappTemplateId: p.whatsappTemplateId,
        defaultRecipientType: p.defaultRecipientType as RecipientTypeKey,
        requireHumanReview: p.requireHumanReview,
        isSensitive: p.isSensitive,
        duplicatePolicy: p.duplicatePolicy as DuplicatePolicyKey,
        updatedBy: p.updatedBy,
        updatedAt: p.updatedAt.toISOString(),
      }))
    : [];

  const deliveryAttempts: CommsMessageAttemptDto[] = permissions.canViewDeliveryLog
    ? attemptRows
        .filter((a) => {
          if (permissions.canViewAllDeliveryAttempts) return true;
          // Production manager sees only production/ready/revision attempts
          return (
            a.eventType === "order.ready" ||
            a.eventType === "revision.updated" ||
            a.eventType === "order.approved"
          );
        })
        .map(mapAttemptRowToDto)
    : [];

  // Scope business events strictly to events referenced by visible notifications or attempts
  const visibleEventIds = new Set<string>([
    ...scopedNotifications.map((n) => n.eventId),
    ...deliveryAttempts.map((a) => a.eventId),
  ]);
  const businessEvents: CommsBusinessEventDto[] = eventRows
    .filter(
      (ev) => permissions.canManageTemplates || visibleEventIds.has(ev.eventId)
    )
    .map((ev) => ({
      eventId: ev.eventId,
      eventType: ev.eventType as CommsEventType,
      subEventType: (ev.subEventType as RevisionSubEventType | null) ?? null,
      entityType: ev.entityType,
      entityId: ev.entityId,
      orderCode: ev.orderCode,
      doorCode: ev.doorCode,
      revisionCode: ev.revisionCode,
      actorId: ev.actorId,
      actorName: ev.actorName,
      actorRole: ev.actorRole as IamRoleKey,
      payload: (ev.payloadJson as Record<string, unknown>) ?? {},
      status: ev.status as "RECORDED" | "SIMULATED" | "ARCHIVED",
      isSimulated: ev.isSimulated,
      occurredAt: ev.occurredAt.toISOString(),
    }));

  const auditEvents: CommsAuditEventDto[] = auditRows.map((a) => ({
    auditId: a.auditId,
    action: a.action as CommsAuditActionType,
    actionLabelAr:
      COMMS_AUDIT_ACTION_LABELS[a.action as CommsAuditActionType] ?? a.action,
    entityType: a.entityType,
    entityId: a.entityId,
    templateCode: a.templateCode,
    versionId: a.versionId,
    orderCode: a.orderCode,
    actorId: a.actorId,
    actorName: a.actorName,
    actorRole: a.actorRole as IamRoleKey,
    previousValueAr: a.previousValueAr,
    nextValueAr: a.nextValueAr,
    details: (a.detailsJson as Record<string, unknown> | null) ?? null,
    occurredAt: a.occurredAt.toISOString(),
  }));

  const kpis = computeNotificationsWorkspaceKpis({
    notifications: scopedNotifications,
    templates,
    attempts: deliveryAttempts,
  });

  return {
    schemaVersion: NOTIFICATIONS_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    channelModeBannerAr: SIMULATION_CHANNEL_BANNER_AR,
    channelModeBadgeAr: SIMULATION_CHANNEL_BADGE_AR,
    actingUser,
    availablePersonas: COMMS_ACTING_PERSONAS,
    permissions,
    kpis,
    notifications: scopedNotifications,
    templates,
    policies,
    deliveryAttempts,
    businessEvents,
    auditEvents,
    sampleOrders,
  };
}

export interface NotificationsHeaderSummaryItem {
  notificationId: string;
  eventType: CommsEventType;
  category: NotificationCategoryKey;
  severity: NotificationSeverityKey;
  titleAr: string;
  messageAr: string;
  orderCode: string | null;
  doorCode: string | null;
  actionLabelAr: string | null;
  actionTarget: string | null;
  requiresAction: boolean;
  actionState: NotificationActionStateKey;
  readAt: string | null;
  createdAt: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface NotificationsHeaderSummaryResponse {
  generatedAt: string;
  actingUser: {
    userId: string;
    roleId: IamRoleKey;
    roleTitleAr: string;
    fullName: string;
  };
  unreadCount: number;
  urgentCount: number;
  actionRequiredCount: number;
  totalCount: number;
  items: NotificationsHeaderSummaryItem[];
}

/**
 * Lightweight server-scoped summary feed for the Unified Topbar Notifications Bell.
 * Enforces the exact same per-user/commercial isolation as Screen 19 (/notifications).
 */
export async function getNotificationsHeaderSummary(
  role?: string | null,
  userId?: string | null,
  limit = 8
): Promise<NotificationsHeaderSummaryResponse> {
  await ensureNotificationsSeeded();

  const actingUser: ActingPersonaOption = resolveActingPersona(role, userId);

  const rows = await prisma.commsUserNotification.findMany({
    where: { recipientUserId: actingUser.userId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const rawNotifications: CommsUserNotificationDto[] = rows.map((n) => ({
    notificationId: n.notificationId,
    eventId: n.eventId,
    eventType: n.eventType as CommsEventType,
    recipientUserId: n.recipientUserId,
    recipientRole: n.recipientRole as IamRoleKey,
    linkedDistributorId: n.linkedDistributorId,
    linkedCustomerId: n.linkedCustomerId,
    salesScopeId: n.salesScopeId,
    stationScopeCode: n.stationScopeCode,
    category: n.category as NotificationCategoryKey,
    severity: n.severity as NotificationSeverityKey,
    titleAr: n.titleAr,
    messageAr: n.messageAr,
    orderCode: n.orderCode,
    doorCode: n.doorCode,
    revisionCode: n.revisionCode,
    sourceLabelAr: n.sourceLabelAr,
    actionType: n.actionType,
    actionLabelAr: n.actionLabelAr,
    actionTarget: n.actionTarget,
    requiresAction: n.requiresAction,
    actionState: n.actionState as NotificationActionStateKey,
    isSimulated: n.isSimulated,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
    source: n.source as "SEEDED" | "LIVE" | "IMPORTED_JSON",
  }));

  const scoped = filterNotificationsForUser(rawNotifications, actingUser);
  const unreadCount = scoped.filter((n) => !n.readAt).length;
  const urgentCount = scoped.filter(
    (n) => !n.readAt && n.severity === "urgent"
  ).length;
  const actionRequiredCount = scoped.filter(
    (n) => n.requiresAction && n.actionState === "OPEN"
  ).length;

  const safeLimit = Math.max(1, Math.min(limit, 20));
  const items: NotificationsHeaderSummaryItem[] = scoped
    .slice(0, safeLimit)
    .map((n) => ({
      notificationId: n.notificationId,
      eventType: n.eventType,
      category: n.category,
      severity: n.severity,
      titleAr: n.titleAr,
      messageAr: n.messageAr,
      orderCode: n.orderCode,
      doorCode: n.doorCode,
      actionLabelAr: n.actionLabelAr,
      actionTarget: n.actionTarget,
      requiresAction: n.requiresAction,
      actionState: n.actionState,
      readAt: n.readAt,
      createdAt: n.createdAt,
      source: n.source,
    }));

  return {
    generatedAt: new Date().toISOString(),
    actingUser: {
      userId: actingUser.userId,
      roleId: actingUser.roleId,
      roleTitleAr: actingUser.roleNameAr,
      fullName: actingUser.fullName,
    },
    unreadCount,
    urgentCount,
    actionRequiredCount,
    totalCount: scoped.length,
    items,
  };
}

async function recordCommsAudit(params: {
  action: CommsAuditActionType;
  entityType: string;
  entityId: string;
  templateCode?: string | null;
  versionId?: string | null;
  orderCode?: string | null;
  actor: ActingPersonaOption;
  previousValueAr?: string | null;
  nextValueAr?: string | null;
  details?: Record<string, unknown> | null;
  source?: "SEEDED" | "LIVE" | "DEMO_TOOL" | "IMPORTED_JSON";
}): Promise<void> {
  await prisma.commsAuditEvent.create({
    data: {
      auditId: makeCode("AUD-COM"),
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      templateCode: params.templateCode ?? null,
      versionId: params.versionId ?? null,
      orderCode: params.orderCode ?? null,
      actorId: params.actor.userId,
      actorName: params.actor.fullName,
      actorRole: params.actor.roleId,
      previousValueAr: params.previousValueAr ?? null,
      nextValueAr: params.nextValueAr ?? null,
      detailsJson: params.details
        ? (params.details as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      source: params.source ?? "LIVE",
    },
  });
}

function assertTemplateManagementAllowed(actor: ActingPersonaOption): void {
  const perms = getCommsPermissionsForRole(actor.roleId);
  if (!perms.canManageTemplates) {
    throw new NotificationsServiceError(
      `الدور «${actor.roleNameAr}» غير مخوّل لإدارة أو تعديل قوالب واتساب العامة — الصلاحية محصورة بمدير المصنع.`,
      403,
      "FORBIDDEN_TEMPLATE_MANAGEMENT"
    );
  }
}

/**
 * Executes all persisted Screen 19 mutations with strict server-side RBAC,
 * validation, duplicate protection, historical text preservation, and audit logging.
 */
export async function executeNotificationsAction(
  payload: NotificationsActionPayload
): Promise<NotificationsActionResult> {
  await ensureNotificationsSeeded();
  const actor = resolveActingPersona(payload.role, payload.userId);
  const perms = getCommsPermissionsForRole(actor.roleId);

  switch (payload.action) {
    // =========================================================================
    // 1. Personal Notification Read/Unread Actions (Strictly Scoped to Acting User!)
    // =========================================================================
    case "MARK_READ": {
      const target = await prisma.commsUserNotification.findUnique({
        where: { notificationId: payload.notificationId },
      });
      if (!target) {
        throw new NotificationsServiceError("الإشعار غير موجود.", 404, "NOT_FOUND");
      }
      if (target.recipientUserId !== actor.userId) {
        throw new NotificationsServiceError(
          "غير مسموح بالتعديل على إشعار يخص مستخدماً آخر.",
          403,
          "FORBIDDEN_CROSS_USER_NOTIFICATION"
        );
      }

      // Idempotency guard: pressing "Mark as Read" multiple times must NOT duplicate audit events!
      if (!target.readAt) {
        await prisma.commsUserNotification.update({
          where: { id: target.id },
          data: { readAt: new Date() },
        });
        await recordCommsAudit({
          action: "NOTIFICATION_MARKED_READ",
          entityType: "NOTIFICATION",
          entityId: target.notificationId,
          orderCode: target.orderCode,
          actor,
          previousValueAr: "غير مقروء",
          nextValueAr: "مقروء (دون تغيير حالة الطلب أو إنجاز المهمة)",
        });
      }

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: "تم تحديد الإشعار كمقروء (تبقى حالة الطلب والإجراء المرتبط دون تغيير).",
      };
    }

    case "MARK_UNREAD": {
      const target = await prisma.commsUserNotification.findUnique({
        where: { notificationId: payload.notificationId },
      });
      if (!target) {
        throw new NotificationsServiceError("الإشعار غير موجود.", 404, "NOT_FOUND");
      }
      if (target.recipientUserId !== actor.userId) {
        throw new NotificationsServiceError(
          "غير مسموح بالتعديل على إشعار يخص مستخدماً آخر.",
          403,
          "FORBIDDEN_CROSS_USER_NOTIFICATION"
        );
      }

      if (target.readAt) {
        await prisma.commsUserNotification.update({
          where: { id: target.id },
          data: { readAt: null },
        });
        await recordCommsAudit({
          action: "NOTIFICATION_MARKED_UNREAD",
          entityType: "NOTIFICATION",
          entityId: target.notificationId,
          orderCode: target.orderCode,
          actor,
          previousValueAr: "مقروء",
          nextValueAr: "غير مقروء",
        });
      }

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: "تمت إعادة الإشعار إلى حالة «غير مقروء».",
      };
    }

    case "MARK_ALL_VISIBLE_READ": {
      const ids = Array.isArray(payload.notificationIds)
        ? payload.notificationIds.filter((s) => typeof s === "string" && s.trim())
        : [];
      if (ids.length > 0) {
        const result = await prisma.commsUserNotification.updateMany({
          where: {
            notificationId: { in: ids },
            recipientUserId: actor.userId,
            readAt: null,
          },
          data: { readAt: new Date() },
        });
        if (result.count > 0) {
          await recordCommsAudit({
            action: "NOTIFICATIONS_BULK_READ",
            entityType: "NOTIFICATION",
            entityId: actor.userId,
            actor,
            nextValueAr: `تم تحديد ${result.count} إشعاراً ظاهراً كمقروء`,
          });
        }
      }

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: "تم تحديد جميع الإشعارات الظاهرة كمقروءة.",
      };
    }

    // =========================================================================
    // 2. WhatsApp Template Studio CRUD, Drafts & Immutable Versioning
    // =========================================================================
    case "CREATE_TEMPLATE": {
      assertTemplateManagementAllowed(actor);
      const code = payload.templateCode.trim().toUpperCase();
      const existing = await prisma.commsWhatsappTemplate.findMany({
        select: {
          templateId: true,
          templateCode: true,
          eventType: true,
          revisionSubEvent: true,
          recipientType: true,
          status: true,
        },
      });
      if (existing.some((t) => t.templateCode.toUpperCase() === code)) {
        throw new NotificationsServiceError(
          `رمز القالب ${code} مستخدم بالفعل في قالب آخر.`,
          409,
          "DUPLICATE_TEMPLATE_CODE"
        );
      }

      const templateId = makeCode("TPL-WA");
      const now = new Date();
      await prisma.commsWhatsappTemplate.create({
        data: {
          templateId,
          templateCode: code,
          nameAr: payload.nameAr.trim(),
          eventType: payload.eventType,
          revisionSubEvent: payload.revisionSubEvent ?? null,
          descriptionAr: payload.descriptionAr.trim(),
          language: payload.language ?? "ar",
          recipientType: payload.recipientType,
          internalHeaderAr: payload.internalHeaderAr?.trim() || null,
          status: "DRAFT",
          activeVersionId: null,
          draftBody: payload.draftBody,
          draftUpdatedAt: now,
          draftUpdatedBy: actor.fullName,
          isDirtyDraft: true,
          source: "LIVE",
        },
      });

      await recordCommsAudit({
        action: "TEMPLATE_CREATED",
        entityType: "TEMPLATE",
        entityId: templateId,
        templateCode: code,
        actor,
        nextValueAr: `إنشاء قالب مسودة: ${payload.nameAr.trim()} (${payload.eventType})`,
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: `تم إنشاء القالب ${code} بحالة «مسودة» بنجاح.`,
      };
    }

    case "SAVE_TEMPLATE_DRAFT": {
      assertTemplateManagementAllowed(actor);
      const existingTpl = await prisma.commsWhatsappTemplate.findUnique({
        where: { templateId: payload.templateId },
        include: { versions: true },
      });
      if (!existingTpl) {
        throw new NotificationsServiceError("القالب غير موجود.", 404, "NOT_FOUND");
      }

      const nextCode = payload.templateCode.trim().toUpperCase();
      const dup = await prisma.commsWhatsappTemplate.findFirst({
        where: {
          templateCode: nextCode,
          templateId: { not: existingTpl.templateId },
        },
      });
      if (dup) {
        throw new NotificationsServiceError(
          `رمز القالب ${nextCode} مستخدم بالفعل لقالب آخر.`,
          409,
          "DUPLICATE_TEMPLATE_CODE"
        );
      }

      const activeVer = existingTpl.versions.find(
        (v) => v.versionId === existingTpl.activeVersionId
      );
      const isDirtyDraft = !activeVer || activeVer.body !== payload.draftBody;

      // Strictly updates DRAFT ONLY — NEVER mutates activeVersionId or historical versions!
      await prisma.commsWhatsappTemplate.update({
        where: { id: existingTpl.id },
        data: {
          nameAr: payload.nameAr.trim(),
          templateCode: nextCode,
          eventType: payload.eventType,
          revisionSubEvent: payload.revisionSubEvent ?? null,
          descriptionAr: payload.descriptionAr.trim(),
          language: payload.language ?? existingTpl.language,
          recipientType: payload.recipientType,
          internalHeaderAr: payload.internalHeaderAr?.trim() || null,
          draftBody: payload.draftBody,
          draftUpdatedAt: new Date(),
          draftUpdatedBy: actor.fullName,
          isDirtyDraft,
        },
      });

      await recordCommsAudit({
        action: "TEMPLATE_DRAFT_SAVED",
        entityType: "TEMPLATE",
        entityId: existingTpl.templateId,
        templateCode: nextCode,
        versionId: existingTpl.activeVersionId,
        actor,
        previousValueAr: existingTpl.draftBody.slice(0, 120),
        nextValueAr: payload.draftBody.slice(0, 120),
        details: { activeVersionUntouched: existingTpl.activeVersionId },
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr:
          "تم حفظ مسودة القالب بنجاح — بقي الإصدار النشط السابق دون أي تغيير.",
      };
    }

    case "RESTORE_ACTIVE_TO_DRAFT": {
      assertTemplateManagementAllowed(actor);
      const existingTpl = await prisma.commsWhatsappTemplate.findUnique({
        where: { templateId: payload.templateId },
        include: { versions: true },
      });
      if (!existingTpl) {
        throw new NotificationsServiceError("القالب غير موجود.", 404, "NOT_FOUND");
      }
      const activeVer = existingTpl.versions.find(
        (v) => v.versionId === existingTpl.activeVersionId
      );
      if (!activeVer) {
        throw new NotificationsServiceError(
          "لا يوجد إصدار نشط سابق لهذا القالب لاستعادته إلى المسودة.",
          400,
          "NO_ACTIVE_VERSION"
        );
      }

      await prisma.commsWhatsappTemplate.update({
        where: { id: existingTpl.id },
        data: {
          draftBody: activeVer.body,
          draftUpdatedAt: new Date(),
          draftUpdatedBy: actor.fullName,
          isDirtyDraft: false,
        },
      });

      await recordCommsAudit({
        action: "TEMPLATE_RESTORED_ACTIVE",
        entityType: "TEMPLATE",
        entityId: existingTpl.templateId,
        templateCode: existingTpl.templateCode,
        versionId: activeVer.versionId,
        actor,
        nextValueAr: `استعادة نص الإصدار النشط ${activeVer.versionId} إلى المسودة`,
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: `تمت استعادة نص الإصدار النشط (${activeVer.versionId}) إلى المسودة.`,
      };
    }

    case "ACTIVATE_TEMPLATE_VERSION": {
      assertTemplateManagementAllowed(actor);
      const existingTpl = await prisma.commsWhatsappTemplate.findUnique({
        where: { templateId: payload.templateId },
        include: { versions: true },
      });
      if (!existingTpl) {
        throw new NotificationsServiceError("القالب غير موجود.", 404, "NOT_FOUND");
      }

      const otherTemplates = await prisma.commsWhatsappTemplate.findMany({
        select: {
          templateId: true,
          templateCode: true,
          eventType: true,
          revisionSubEvent: true,
          recipientType: true,
          status: true,
        },
      });

      const validation = validateWhatsAppTemplate({
        templateId: existingTpl.templateId,
        templateCode: existingTpl.templateCode,
        nameAr: existingTpl.nameAr,
        eventType: existingTpl.eventType as CommsEventType,
        revisionSubEvent:
          (existingTpl.revisionSubEvent as RevisionSubEventType | null) ?? null,
        recipientType: existingTpl.recipientType as RecipientTypeKey,
        body: existingTpl.draftBody,
        existingTemplates: otherTemplates.map((t) => ({
          templateId: t.templateId,
          templateCode: t.templateCode,
          eventType: t.eventType as CommsEventType,
          revisionSubEvent:
            (t.revisionSubEvent as RevisionSubEventType | null) ?? null,
          recipientType: t.recipientType as RecipientTypeKey,
          status: t.status,
        })),
      });

      if (!validation.isValidForActivation) {
        const firstErr =
          validation.issues.find((i) => i.severity === "error")?.messageAr ??
          "القالب غير صالح ولا يمكن تفعيله.";
        throw new NotificationsServiceError(firstErr, 400, "TEMPLATE_INVALID", {
          validation,
        });
      }

      const nextVerNum =
        existingTpl.versions.reduce((max, v) => Math.max(max, v.versionNumber), 0) +
        1;
      const newVersionId = `${existingTpl.templateCode}-V${nextVerNum}`;
      const now = new Date();

      await prisma.$transaction([
        prisma.commsTemplateVersion.create({
          data: {
            versionId: newVersionId,
            templateRecordId: existingTpl.id,
            templateId: existingTpl.templateId,
            versionNumber: nextVerNum,
            body: existingTpl.draftBody,
            variablesJson: validation.detectedVariables as unknown as Prisma.InputJsonValue,
            validationStatus: validation.status,
            validationSummaryJson: validation as unknown as Prisma.InputJsonValue,
            createdBy: actor.fullName,
            createdByRole: actor.roleId,
            changeNoteAr:
              payload.changeNoteAr?.trim() ||
              `تفعيل الإصدار ${newVersionId} داخل محاكاة أحداث سنديان`,
            createdAt: now,
            activatedAt: now,
            source: "LIVE",
          },
        }),
        prisma.commsWhatsappTemplate.update({
          where: { id: existingTpl.id },
          data: {
            status: "ACTIVE_SIMULATION",
            activeVersionId: newVersionId,
            isDirtyDraft: false,
            draftUpdatedAt: now,
            draftUpdatedBy: actor.fullName,
          },
        }),
      ]);

      await recordCommsAudit({
        action: "TEMPLATE_VERSION_ACTIVATED",
        entityType: "TEMPLATE_VERSION",
        entityId: existingTpl.templateId,
        templateCode: existingTpl.templateCode,
        versionId: newVersionId,
        actor,
        previousValueAr: existingTpl.activeVersionId ?? "لا يوجد إصدار نشط سابق",
        nextValueAr: `نشط في المحاكاة — ${newVersionId} (المحاولات التاريخية السابقة محتفظ بها دون تعديل)`,
      });

      // Soft sync to Executive FactoryActivityLog
      await prisma.factoryActivityLog
        .create({
          data: {
            eventType: "COMMS_TEMPLATE_ACTIVATED",
            titleAr: `تفعيل إصدار قالب واتساب (${newVersionId})`,
            descriptionAr: `تم تفعيل الإصدار ${newVersionId} للقالب «${existingTpl.nameAr}» ضمن بيئة المحاكاة التجريبية مع الحفاظ على سجل الإصدارات السابقة.`,
            actorName: actor.fullName,
            actorRole: actor.roleId,
          },
        })
        .catch(() => undefined);

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: `تم تفعيل الإصدار الجديد ${newVersionId} في المحاكاة بنجاح مع حفظ الإصدارات والرسائل السابقة دون تعديل.`,
      };
    }

    case "ARCHIVE_TEMPLATE": {
      assertTemplateManagementAllowed(actor);
      const existingTpl = await prisma.commsWhatsappTemplate.findUnique({
        where: { templateId: payload.templateId },
      });
      if (!existingTpl) {
        throw new NotificationsServiceError("القالب غير موجود.", 404, "NOT_FOUND");
      }

      await prisma.commsWhatsappTemplate.update({
        where: { id: existingTpl.id },
        data: { status: "ARCHIVED" },
      });

      await recordCommsAudit({
        action: "TEMPLATE_ARCHIVED",
        entityType: "TEMPLATE",
        entityId: existingTpl.templateId,
        templateCode: existingTpl.templateCode,
        versionId: existingTpl.activeVersionId,
        actor,
        previousValueAr: existingTpl.status,
        nextValueAr: "ARCHIVED (مؤرشف)",
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: `تمت أرشفة القالب ${existingTpl.templateCode} مع الاحتفاظ بكامل سجل إصداراته ومحاولاته.`,
      };
    }

    // =========================================================================
    // 3. Template Test Runner (NEVER creates a delivery attempt!)
    // =========================================================================
    case "TEST_TEMPLATE": {
      assertTemplateManagementAllowed(actor);
      const existingTpl = await prisma.commsWhatsappTemplate.findUnique({
        where: { templateId: payload.templateId },
      });
      if (!existingTpl) {
        throw new NotificationsServiceError("القالب غير موجود.", 404, "NOT_FOUND");
      }

      const orders = await loadSynchronizedSampleOrders();
      const order = orders.find((o) => o.orderCode === payload.orderCode);
      if (!order) {
        throw new NotificationsServiceError(
          `الطلب التجريبي ${payload.orderCode} غير موجود.`,
          404,
          "SAMPLE_ORDER_NOT_FOUND"
        );
      }

      const bodyToTest =
        typeof payload.bodyOverride === "string"
          ? payload.bodyOverride
          : existingTpl.draftBody;

      const testResult = resolveTemplateVariablesSafely({
        body: bodyToTest,
        order,
        eventType: existingTpl.eventType as CommsEventType,
        revisionSubEvent:
          (existingTpl.revisionSubEvent as RevisionSubEventType | null) ?? null,
        trackingLinkMode: payload.trackingLinkMode,
      });

      await recordCommsAudit({
        action: "TEMPLATE_TESTED",
        entityType: "TEMPLATE",
        entityId: existingTpl.templateId,
        templateCode: existingTpl.templateCode,
        versionId: existingTpl.activeVersionId,
        orderCode: order.orderCode,
        actor,
        nextValueAr: `نتيجة الاختبار: ${testResult.testStatus} — ${testResult.summaryMessageAr}`,
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        testResult,
        messageAr: testResult.summaryMessageAr,
      };
    }

    // =========================================================================
    // 4. Simulate Send (STRICT: MOCK_SENT or FAILED ONLY — NEVER SENT_EXAMPLE!)
    // =========================================================================
    case "SIMULATE_SEND": {
      assertTemplateManagementAllowed(actor);
      const existingTpl = await prisma.commsWhatsappTemplate.findUnique({
        where: { templateId: payload.templateId },
        include: { versions: true },
      });
      if (!existingTpl) {
        throw new NotificationsServiceError("القالب غير موجود.", 404, "NOT_FOUND");
      }

      const orders = await loadSynchronizedSampleOrders();
      const order = orders.find((o) => o.orderCode === payload.orderCode);
      if (!order) {
        throw new NotificationsServiceError(
          `الطلب ${payload.orderCode} غير موجود في بيانات الاختبار.`,
          404,
          "SAMPLE_ORDER_NOT_FOUND"
        );
      }

      const failureScenario: SimulationFailureScenarioKey =
        payload.failureScenario ?? "NONE";

      const activeVer = existingTpl.versions.find(
        (v) => v.versionId === existingTpl.activeVersionId
      );
      const bodyForSimulation = payload.useDraftBody
        ? existingTpl.draftBody
        : (activeVer?.body ?? existingTpl.draftBody);
      const versionIdForSimulation =
        !payload.useDraftBody && activeVer
          ? activeVer.versionId
          : `${existingTpl.templateCode}-DRAFT`;

      const validation = validateWhatsAppTemplate({
        templateId: existingTpl.templateId,
        templateCode: existingTpl.templateCode,
        nameAr: existingTpl.nameAr,
        eventType: existingTpl.eventType as CommsEventType,
        revisionSubEvent:
          (existingTpl.revisionSubEvent as RevisionSubEventType | null) ?? null,
        recipientType: existingTpl.recipientType as RecipientTypeKey,
        body: bodyForSimulation,
      });

      const preview = resolveTemplateVariablesSafely({
        body: bodyForSimulation,
        order,
        eventType: existingTpl.eventType as CommsEventType,
        revisionSubEvent:
          (existingTpl.revisionSubEvent as RevisionSubEventType | null) ?? null,
        trackingLinkMode: payload.trackingLinkMode,
      });

      // Scenario 19 / 21 / 22 Guard: NEVER allow simulating an ineligible business event as a valid mock send!
      if (failureScenario === "NONE" && !preview.eligibility.eligible) {
        throw new NotificationsServiceError(
          preview.eligibility.messageAr,
          422,
          preview.eligibility.blockerCode ?? "INELIGIBLE_ORDER_EVENT",
          { preview }
        );
      }

      // Scenario 10 Guard: NEVER allow simulating an invalid / incomplete template as valid!
      if (
        failureScenario === "NONE" &&
        (!validation.isValidForActivation || !preview.canSimulateSuccess)
      ) {
        throw new NotificationsServiceError(
          `لا يمكن تسجيل محاكاة إرسال صالحة لقالب غير مكتمل أو يحتوي على متغيرات غير معروفة: ${preview.summaryMessageAr}`,
          422,
          "INVALID_OR_INCOMPLETE_TEMPLATE",
          { validation, preview }
        );
      }

      // Determine failure vs mock_sent deterministically (NEVER random!)
      let attemptStatus: "MOCK_SENT" | "FAILED" = "MOCK_SENT";
      let failureReasonCode: string | null = null;
      let failureReasonAr: string | null = null;

      if (failureScenario !== "NONE") {
        attemptStatus = "FAILED";
        failureReasonCode = failureScenario;
        failureReasonAr =
          FAILURE_SCENARIO_OPTIONS.find((f) => f.key === failureScenario)
            ?.failureReasonAr ?? "فشل محاكاة موثق.";
      } else if (existingTpl.status !== "ACTIVE_SIMULATION") {
        attemptStatus = "FAILED";
        failureReasonCode = "INACTIVE_TEMPLATE";
        failureReasonAr =
          "القالب المحدد ليس في حالة «نشط في المحاكاة» (مسودة أو مؤرشف).";
      } else if (!order.hasRecipientPhone) {
        attemptStatus = "FAILED";
        failureReasonCode = "NO_RECIPIENT_PHONE";
        failureReasonAr = `لا يوجد رقم مستلم مسجل وموثق للجهة المستلمة (${order.customerName}).`;
      }

      // Determine recipientRef strictly matching recipientType
      const recipientType = existingTpl.recipientType as RecipientTypeKey;
      const recipientRef =
        recipientType === "DISTRIBUTOR" && order.distributorPartyId
          ? order.distributorPartyId
          : recipientType === "SALES_REP"
            ? order.salesRepId
            : order.customerPartyId;
      const recipientNameAr =
        recipientType === "DISTRIBUTOR" && order.distributorName
          ? order.distributorName
          : recipientType === "SALES_REP"
            ? order.salesRepName
            : order.customerName;
      const recipientMaskedContact =
        failureReasonCode === "NO_RECIPIENT_PHONE" || !order.hasRecipientPhone
          ? "لا يوجد رقم مسجل"
          : (order.recipientMaskedContact ?? "+9665****00 (تجريبي)");

      // Resolve or create a deterministic business event reference for deduplication (Scenario 17!)
      let resolvedEventId = payload.eventId?.trim() || "";
      let resolvedEventRecordId: string | null = null;

      if (resolvedEventId) {
        const foundEv = await prisma.commsBusinessEvent.findUnique({
          where: { eventId: resolvedEventId },
        });
        if (foundEv) resolvedEventRecordId = foundEv.id;
      } else {
        const matchingEv = await prisma.commsBusinessEvent.findFirst({
          where: {
            orderCode: order.orderCode,
            eventType: existingTpl.eventType,
          },
          orderBy: { occurredAt: "desc" },
        });
        if (matchingEv) {
          resolvedEventId = matchingEv.eventId;
          resolvedEventRecordId = matchingEv.id;
        } else {
          resolvedEventId = `EVT-SIM-${order.orderCode}-${existingTpl.eventType.replace(/\./g, "_").toUpperCase()}`;
          const existingSimEv = await prisma.commsBusinessEvent.findUnique({
            where: { eventId: resolvedEventId },
          });
          if (existingSimEv) {
            resolvedEventRecordId = existingSimEv.id;
          } else {
            const createdEv = await prisma.commsBusinessEvent.create({
              data: {
                eventId: resolvedEventId,
                eventType: existingTpl.eventType,
                subEventType: existingTpl.revisionSubEvent,
                entityType: "ORDER",
                entityId: order.orderCode,
                orderCode: order.orderCode,
                revisionCode: order.revisionCode,
                actorId: actor.userId,
                actorName: actor.fullName,
                actorRole: actor.roleId,
                payloadJson: {
                  simulatedFromStudio: true,
                  orderStatus: order.orderStatus,
                } as Prisma.InputJsonValue,
                status: "SIMULATED",
                isSimulated: true,
                source: "LIVE",
              },
            });
            resolvedEventRecordId = createdEv.id;
          }
        }
      }

      const logicalKey = buildLogicalAttemptKey({
        eventId: resolvedEventId,
        channel: "WHATSAPP_SIMULATION",
        recipientRef,
        templateVersionId: versionIdForSimulation,
      });

      // Scenario 17: Duplicate Attempt Prevention Guard!
      const duplicateRow = await prisma.commsMessageAttempt.findFirst({
        where: { idempotencyLogicalKey: logicalKey },
        orderBy: { attemptedAt: "desc" },
      });

      if (duplicateRow) {
        const workspace = await getNotificationsWorkspace(
          actor.roleId,
          actor.userId
        );
        return {
          workspace,
          duplicateAttempt: mapAttemptRowToDto(duplicateRow),
          messageAr: `تم منع التكرار: توجد محاولة سابقة (${duplicateRow.attemptId}) لنفس الحدث والمستلم وإصدار القالب (${duplicateRow.templateVersionId}) بحالة «${duplicateRow.status === "MOCK_SENT" ? "وهمي" : duplicateRow.status === "FAILED" ? "فشل" : "أُرسل"}». استخدم «إعادة المحاولة التجريبية» إذا أردت إعادة المحاولة صراحةً.`,
        };
      }

      const attemptId = makeCode("ATT-SIM");
      const createdAttemptRow = await prisma.commsMessageAttempt.create({
        data: {
          attemptId,
          idempotencyLogicalKey: logicalKey,
          eventRecordId: resolvedEventRecordId,
          eventId: resolvedEventId,
          eventType: existingTpl.eventType,
          templateRecordId: existingTpl.id,
          templateId: existingTpl.templateId,
          templateCode: existingTpl.templateCode,
          templateNameAr: existingTpl.nameAr,
          templateVersionId: versionIdForSimulation,
          recipientRef,
          recipientNameAr,
          recipientMaskedContact,
          recipientType,
          linkedDistributorId: order.distributorPartyId,
          linkedCustomerId: order.customerPartyId,
          orderCode: order.orderCode,
          renderedMessage: preview.renderedText, // FROZEN snapshot forever!
          channel: "WHATSAPP_SIMULATION",
          mode: "SIMULATION",
          status: attemptStatus, // Strictly MOCK_SENT or FAILED — NEVER SENT_EXAMPLE!
          failureReasonCode,
          failureReasonAr,
          resultSourceAr:
            attemptStatus === "MOCK_SENT"
              ? "محاكاة محلية — لم تُرسل رسالة حقيقية"
              : "فشل محاكاة موثق — لم تُرسل رسالة حقيقية",
          initiatedById: actor.userId,
          initiatedByName: actor.fullName,
          initiatedByRole: actor.roleId,
          isHistoricalExample: false,
          source: "LIVE",
        },
      });

      await recordCommsAudit({
        action:
          attemptStatus === "MOCK_SENT"
            ? "SIMULATION_ATTEMPT_RECORDED"
            : "SIMULATION_ATTEMPT_FAILED",
        entityType: "ATTEMPT",
        entityId: attemptId,
        templateCode: existingTpl.templateCode,
        versionId: versionIdForSimulation,
        orderCode: order.orderCode,
        actor,
        nextValueAr:
          attemptStatus === "MOCK_SENT"
            ? SIMULATION_SUCCESS_RESULT_AR
            : `فشل محاكاة: ${failureReasonAr}`,
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        createdAttempt: mapAttemptRowToDto(createdAttemptRow),
        messageAr:
          attemptStatus === "MOCK_SENT"
            ? SIMULATION_SUCCESS_RESULT_AR
            : `تم تسجيل محاولة فاشلة تجريبية (${attemptId}): ${failureReasonAr}`,
      };
    }

    // =========================================================================
    // 5. Explicit Retry Simulation (Scenario 18 — Preserves Original Failed Row!)
    // =========================================================================
    case "RETRY_ATTEMPT": {
      assertTemplateManagementAllowed(actor);
      const prev = await prisma.commsMessageAttempt.findUnique({
        where: { attemptId: payload.previousAttemptId },
      });
      if (!prev) {
        throw new NotificationsServiceError(
          "المحاولة السابقة غير موجودة.",
          404,
          "NOT_FOUND"
        );
      }

      const reason = payload.retryReasonAr?.trim();
      if (!reason || reason.length < 4) {
        throw new NotificationsServiceError(
          "يرجى توثيق سبب إعادة المحاولة التجريبية (4 أحرف على الأقل).",
          400,
          "RETRY_REASON_REQUIRED"
        );
      }

      const failureScenario: SimulationFailureScenarioKey =
        payload.failureScenario ?? "NONE";
      const isFailure = failureScenario !== "NONE";
      const failureReasonAr = isFailure
        ? (FAILURE_SCENARIO_OPTIONS.find((f) => f.key === failureScenario)
            ?.failureReasonAr ?? "فشل محاكاة متكرر.")
        : null;

      const newAttemptId = makeCode("ATT-RTY");
      const retryLogicalKey = `${prev.idempotencyLogicalKey}::RETRY::${newAttemptId}`;

      const createdRetry = await prisma.commsMessageAttempt.create({
        data: {
          attemptId: newAttemptId,
          idempotencyLogicalKey: retryLogicalKey,
          eventRecordId: prev.eventRecordId,
          eventId: prev.eventId,
          eventType: prev.eventType,
          templateRecordId: prev.templateRecordId,
          templateId: prev.templateId,
          templateCode: prev.templateCode,
          templateNameAr: prev.templateNameAr,
          templateVersionId: prev.templateVersionId,
          recipientRef: prev.recipientRef,
          recipientNameAr: prev.recipientNameAr,
          recipientMaskedContact:
            !isFailure && prev.recipientMaskedContact === "لا يوجد رقم مسجل"
              ? "+9665****99 (رقم تجريبي محدّث)"
              : prev.recipientMaskedContact,
          recipientType: prev.recipientType,
          linkedDistributorId: prev.linkedDistributorId,
          linkedCustomerId: prev.linkedCustomerId,
          orderCode: prev.orderCode,
          renderedMessage: prev.renderedMessage, // Preserves exact snapshot!
          channel: "WHATSAPP_SIMULATION",
          mode: "SIMULATION",
          status: isFailure ? "FAILED" : "MOCK_SENT",
          failureReasonCode: isFailure ? failureScenario : null,
          failureReasonAr,
          resultSourceAr: isFailure
            ? "إعادة محاولة تجريبية فاشلة — لم تُرسل رسالة حقيقية"
            : "إعادة محاولة تجريبية ناجحة (وهمي) — لم تُرسل رسالة حقيقية",
          initiatedById: actor.userId,
          initiatedByName: actor.fullName,
          initiatedByRole: actor.roleId,
          previousAttemptId: prev.attemptId,
          retryReasonAr: reason,
          isHistoricalExample: false,
          source: "LIVE",
        },
      });

      await recordCommsAudit({
        action: "ATTEMPT_RETRIED",
        entityType: "ATTEMPT",
        entityId: newAttemptId,
        templateCode: prev.templateCode,
        versionId: prev.templateVersionId,
        orderCode: prev.orderCode,
        actor,
        previousValueAr: `المحاولة السابقة: ${prev.attemptId} (${prev.status})`,
        nextValueAr: `إعادة محاولة ${newAttemptId} (${createdRetry.status}) — السبب: ${reason}`,
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        createdAttempt: mapAttemptRowToDto(createdRetry),
        messageAr: isFailure
          ? `تم تسجيل إعادة محاولة فاشلة (${newAttemptId}) مرتبطة بالمحاولة ${prev.attemptId} مع حفظ السجل السابق.`
          : `تم تسجيل إعادة المحاولة التجريبية (${newAttemptId}) بنجاح (وهمي) مع الاحتفاظ بالمحاولة السابقة ${prev.attemptId}.`,
      };
    }

    // =========================================================================
    // 6. Update Event Notification Policy (Section 24)
    // =========================================================================
    case "UPDATE_EVENT_POLICY": {
      assertTemplateManagementAllowed(actor);
      if (!(payload.eventType in COMMS_EVENT_REGISTRY)) {
        throw new NotificationsServiceError("نوع الحدث غير معروف.", 400);
      }

      await prisma.commsNotificationPolicy.upsert({
        where: { eventType: payload.eventType },
        update: {
          internalEnabled: payload.internalEnabled,
          internalTargetRolesJson:
            payload.internalTargetRoles as unknown as Prisma.InputJsonValue,
          whatsappEnabled: payload.whatsappEnabled,
          whatsappTemplateId: payload.whatsappTemplateId ?? null,
          defaultRecipientType: payload.defaultRecipientType,
          requireHumanReview: payload.requireHumanReview,
          isSensitive: payload.isSensitive,
          duplicatePolicy: payload.duplicatePolicy,
          updatedBy: actor.fullName,
        },
        create: {
          eventType: payload.eventType,
          internalEnabled: payload.internalEnabled,
          internalTargetRolesJson:
            payload.internalTargetRoles as unknown as Prisma.InputJsonValue,
          whatsappEnabled: payload.whatsappEnabled,
          whatsappTemplateId: payload.whatsappTemplateId ?? null,
          defaultRecipientType: payload.defaultRecipientType,
          requireHumanReview: payload.requireHumanReview,
          isSensitive: payload.isSensitive,
          duplicatePolicy: payload.duplicatePolicy,
          updatedBy: actor.fullName,
        },
      });

      await recordCommsAudit({
        action: "POLICY_UPDATED",
        entityType: "POLICY",
        entityId: payload.eventType,
        actor,
        nextValueAr: `داخلي: ${payload.internalEnabled ? "مفعّل" : "معطّل"} · واتساب محاكاة: ${payload.whatsappEnabled ? "مفعّل" : "معطّل"} · منع التكرار: ${payload.duplicatePolicy}`,
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: `تم تحديث سياسة الإشعارات للحدث «${COMMS_EVENT_REGISTRY[payload.eventType].shortLabelAr}».`,
      };
    }

    // =========================================================================
    // 7. Demo Toolbar Event Generator (Section 45 — Zero Side Effects on Real Orders!)
    // =========================================================================
    case "DEMO_TRIGGER_EVENT": {
      if (!perms.canUseDemoTools && actor.roleId !== "factory_manager") {
        throw new NotificationsServiceError(
          "أدوات العرض التجريبي متاحة لمدير المصنع فقط.",
          403,
          "FORBIDDEN_DEMO_TOOLS"
        );
      }

      const eventId = makeCode("EVT-DEMO");
      const notificationId = makeCode("NTF-DEMO");

      const demoCatalog: Record<
        typeof payload.demoKind,
        {
          eventType: CommsEventType;
          orderCode: string;
          category: NotificationCategoryKey;
          severity: NotificationSeverityKey;
          titleAr: string;
          messageAr: string;
          actionType: string;
          actionLabelAr: string;
          actionTarget: string;
        }
      > = {
        GENERIC_NOTIFICATION: {
          eventType: "system.admin_alert",
          orderCode: "ORD-2026-0042",
          category: "system",
          severity: "normal",
          titleAr: "إشعار تجريبي — متابعة سير العمل",
          messageAr:
            "إشعار مولّد عبر أدوات العرض التجريبي للتحقق من عداد غير المقروء والفلاتر (لا يغيّر حالة الطلب أو المخزون).",
          actionType: "OPEN_ORDER",
          actionLabelAr: "فتح الطلب",
          actionTarget: "/orders/ORD-2026-0042",
        },
        SIMULATED_APPROVAL: {
          eventType: "order.approved",
          orderCode: "ORD-2026-0062",
          category: "approvals",
          severity: "important",
          titleAr: "[تجريبي] محاكاة حدث اعتماد طلب ORD-2026-0062",
          messageAr:
            "حدث اعتماد تجريبي للعرض فقط — لم يصدر قرار اعتماد حقيقي ولم تتغير حالة الطلب في شاشة الاعتماد 07.",
          actionType: "OPEN_APPROVAL",
          actionLabelAr: "فتح الاعتماد",
          actionTarget: "/approval?orderId=ORD-2026-0062",
        },
        SIMULATED_CORRECTION: {
          eventType: "order.correction_requested",
          orderCode: "ORD-2026-0053",
          category: "corrections",
          severity: "urgent",
          titleAr: "[تجريبي] محاكاة طلب تصحيح للطلب ORD-2026-0053",
          messageAr:
            "حدث طلب تصحيح تجريبي للعرض فقط: تأكيد سماكة الحلق ومطابقة اتجاه الفتح قبل الاعتماد.",
          actionType: "VIEW_CORRECTIONS",
          actionLabelAr: "عرض التصحيحات",
          actionTarget: "/orders/ORD-2026-0053",
        },
        SIMULATED_READY_ELIGIBLE: {
          eventType: "order.ready",
          orderCode: "ORD-2026-0063",
          category: "delivery",
          severity: "important",
          titleAr: "[تجريبي] محاكاة جاهزية طلب مستوفٍ للشروط (ORD-2026-0063)",
          messageAr:
            "الطلب ORD-2026-0063 (6/6 أبواب جاهزة ومجتازة للجودة) مستوفٍ لشروط حدث الجاهزية التجريبي (بعكس ORD-2026-0042 غير المكتمل).",
          actionType: "OPEN_DELIVERY",
          actionLabelAr: "فتح التسليم",
          actionTarget: "/delivery?orderId=ORD-2026-0063",
        },
      };

      const spec = demoCatalog[payload.demoKind];
      const createdEv = await prisma.commsBusinessEvent.create({
        data: {
          eventId,
          eventType: spec.eventType,
          entityType: "ORDER",
          entityId: spec.orderCode,
          orderCode: spec.orderCode,
          actorId: actor.userId,
          actorName: actor.fullName,
          actorRole: actor.roleId,
          payloadJson: {
            demoToolbarGenerated: true,
            doesNotMutateOrderState: true,
          } as Prisma.InputJsonValue,
          status: "SIMULATED",
          isSimulated: true,
          source: "DEMO_TOOL",
        },
      });

      await prisma.commsUserNotification.create({
        data: {
          notificationId,
          eventRecordId: createdEv.id,
          eventId,
          eventType: spec.eventType,
          recipientUserId: actor.userId,
          recipientRole: actor.roleId,
          category: spec.category,
          severity: spec.severity,
          titleAr: spec.titleAr,
          messageAr: spec.messageAr,
          orderCode: spec.orderCode,
          sourceLabelAr: "أدوات العرض التجريبي (محاكاة)",
          actionType: spec.actionType,
          actionLabelAr: spec.actionLabelAr,
          actionTarget: spec.actionTarget,
          requiresAction: true,
          actionState: "OPEN",
          isSimulated: true,
          readAt: null,
          source: "DEMO_TOOL",
        },
      });

      await recordCommsAudit({
        action: "DEMO_EVENT_TRIGGERED",
        entityType: "DEMO",
        entityId: eventId,
        orderCode: spec.orderCode,
        actor,
        nextValueAr: `${spec.titleAr} (دون تعديل حالة الطلب أو المالية أو الإنتاج)`,
        source: "DEMO_TOOL",
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr: `تم توليد إشعار تجريبي (${notificationId}) دون التأثير على بيانات الطلبات أو الإنتاج أو المدفوعات.`,
      };
    }

    // =========================================================================
    // 8. Privacy-Safe JSON Export (Full + Partial Scopes, Masked Contacts, Zero Secrets)
    // =========================================================================
    case "EXPORT_JSON": {
      if (!perms.canExportImport && payload.scope !== "USER_NOTIFICATIONS") {
        throw new NotificationsServiceError(
          "غير مخول بتصدير بيانات القوالب وسجل الإرسال.",
          403,
          "FORBIDDEN_EXPORT"
        );
      }

      const scope = payload.scope ?? "FULL";
      const ws = await getNotificationsWorkspace(actor.roleId, actor.userId);

      const filteredAttempts =
        scope === "FILTERED_ATTEMPTS" && Array.isArray(payload.attemptIds)
          ? ws.deliveryAttempts.filter((a) =>
              payload.attemptIds!.includes(a.attemptId)
            )
          : ws.deliveryAttempts;

      const maskedAttempts = filteredAttempts.map((a) => ({
        ...a,
        recipientMaskedContact: maskContactForExport(a.recipientMaskedContact),
      }));

      const allVersions: CommsTemplateVersionDto[] = ws.templates.flatMap(
        (t) => t.versions
      );

      const exportBundle: CommunicationsExportBundle = {
        schemaVersion: NOTIFICATIONS_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        exportScope: scope,
        simulationModeNoticeAr: SIMULATION_CHANNEL_BANNER_AR,
        containsApiSecrets: false,
        contactsMasked: true,
        businessEvents: scope === "FULL" ? ws.businessEvents : [],
        notifications:
          scope === "FULL" || scope === "USER_NOTIFICATIONS"
            ? ws.notifications
            : [],
        templates:
          scope === "FULL" || scope === "TEMPLATES_ONLY"
            ? ws.templates.map((t) => ({
                templateId: t.templateId,
                templateCode: t.templateCode,
                nameAr: t.nameAr,
                eventType: t.eventType,
                revisionSubEvent: t.revisionSubEvent,
                descriptionAr: t.descriptionAr,
                language: t.language,
                recipientType: t.recipientType,
                internalHeaderAr: t.internalHeaderAr,
                status: t.status,
                activeVersionId: t.activeVersionId,
                draftBody: t.draftBody,
              }))
            : [],
        templateVersions:
          scope === "FULL" || scope === "TEMPLATES_ONLY" ? allVersions : [],
        variables: TEMPLATE_VARIABLE_CATALOG,
        deliveryAttempts:
          scope === "FULL" || scope === "FILTERED_ATTEMPTS"
            ? maskedAttempts
            : [],
        notificationPolicies: scope === "FULL" ? ws.policies : [],
        auditEvents: scope === "FULL" ? ws.auditEvents : [],
      };

      return {
        workspace: ws,
        exportBundle,
        messageAr: "تم تجهيز حزمة JSON بنجاح (أرقام الاتصال مقنّعة وبدون أي مفاتيح أو أسرار API).",
      };
    }

    // =========================================================================
    // 9. Conflict-Checked Non-Duplicating JSON Import (Scenario 25!)
    // =========================================================================
    case "IMPORT_JSON": {
      assertTemplateManagementAllowed(actor);

      const [exTpls, exVers, exNtfs, exAtts] = await Promise.all([
        prisma.commsWhatsappTemplate.findMany({
          select: { templateId: true, templateCode: true, id: true },
        }),
        prisma.commsTemplateVersion.findMany({ select: { versionId: true } }),
        prisma.commsUserNotification.findMany({
          select: { notificationId: true },
        }),
        prisma.commsMessageAttempt.findMany({ select: { attemptId: true } }),
      ]);

      const templateIdSet = new Set(exTpls.map((t) => t.templateId));
      const templateCodeSet = new Set(
        exTpls.map((t) => t.templateCode.toUpperCase())
      );
      const templateDbIdMap = new Map(exTpls.map((t) => [t.templateId, t.id]));
      const versionIdSet = new Set(exVers.map((v) => v.versionId));
      const notifIdSet = new Set(exNtfs.map((n) => n.notificationId));
      const attemptIdSet = new Set(exAtts.map((a) => a.attemptId));

      const validation = validateCommunicationsImportJson(payload.rawJsonText, {
        templateIds: templateIdSet,
        templateCodes: templateCodeSet,
        versionIds: versionIdSet,
        notificationIds: notifIdSet,
        attemptIds: attemptIdSet,
      });

      if (!validation.valid || !validation.parsed) {
        throw new NotificationsServiceError(
          validation.errors.join(" | "),
          400,
          "INVALID_IMPORT_JSON",
          { errors: validation.errors }
        );
      }

      let importedTemplates = 0;
      let importedVersions = 0;
      let importedNotifications = 0;
      let importedAttempts = 0;
      let skippedDuplicates = 0;

      // 1. Import non-duplicate templates (never silently overwrite!)
      for (const t of validation.parsed.templates) {
        const tid = String(t.templateId);
        const tcode = String(t.templateCode).toUpperCase();
        if (templateIdSet.has(tid) || templateCodeSet.has(tcode)) {
          skippedDuplicates += 1;
          continue;
        }
        const created = await prisma.commsWhatsappTemplate.create({
          data: {
            templateId: tid,
            templateCode: tcode,
            nameAr: String(t.nameAr ?? tcode),
            eventType: String(t.eventType),
            revisionSubEvent: t.revisionSubEvent
              ? String(t.revisionSubEvent)
              : null,
            descriptionAr: String(t.descriptionAr ?? ""),
            language: t.language === "en" ? "en" : "ar",
            recipientType: String(t.recipientType ?? "CUSTOMER"),
            internalHeaderAr: t.internalHeaderAr
              ? String(t.internalHeaderAr)
              : null,
            status: String(t.status ?? "DRAFT"),
            activeVersionId: t.activeVersionId ? String(t.activeVersionId) : null,
            draftBody: String(t.draftBody ?? ""),
            draftUpdatedBy: actor.fullName,
            isDirtyDraft: false,
            source: "IMPORTED_JSON",
          },
        });
        templateIdSet.add(tid);
        templateCodeSet.add(tcode);
        templateDbIdMap.set(tid, created.id);
        importedTemplates += 1;
      }

      // 2. Import non-duplicate template versions
      for (const v of validation.parsed.templateVersions) {
        const vid = String(v.versionId);
        const tid = String(v.templateId ?? "");
        const dbTplId = templateDbIdMap.get(tid);
        if (versionIdSet.has(vid) || !dbTplId) {
          skippedDuplicates += 1;
          continue;
        }
        const body = String(v.body ?? "");
        await prisma.commsTemplateVersion.create({
          data: {
            versionId: vid,
            templateRecordId: dbTplId,
            templateId: tid,
            versionNumber: Number(v.versionNumber ?? 1),
            body,
            variablesJson: extractTemplateVariables(
              body
            ) as unknown as Prisma.InputJsonValue,
            validationStatus: String(v.validationStatus ?? "VALID"),
            validationSummaryJson: (v.validationSummary ?? {
              status: "VALID",
              isValidForActivation: true,
              detectedVariables: extractTemplateVariables(body),
              unknownVariables: [],
              incompatibleVariables: [],
              missingRequiredVariables: [],
              issues: [],
            }) as Prisma.InputJsonValue,
            createdBy: String(v.createdBy ?? actor.fullName),
            createdByRole: String(v.createdByRole ?? actor.roleId),
            changeNoteAr: v.changeNoteAr ? String(v.changeNoteAr) : null,
            source: "IMPORTED_JSON",
          },
        });
        versionIdSet.add(vid);
        importedVersions += 1;
      }

      // 3. Import non-duplicate notifications
      for (const n of validation.parsed.notifications) {
        const nid = String(n.notificationId);
        if (notifIdSet.has(nid)) {
          skippedDuplicates += 1;
          continue;
        }
        await prisma.commsUserNotification.create({
          data: {
            notificationId: nid,
            eventId: String(n.eventId ?? "EVT-IMPORTED"),
            eventType: String(n.eventType),
            recipientUserId: String(n.recipientUserId),
            recipientRole: String(n.recipientRole ?? "factory_manager"),
            linkedDistributorId: n.linkedDistributorId
              ? String(n.linkedDistributorId)
              : null,
            linkedCustomerId: n.linkedCustomerId
              ? String(n.linkedCustomerId)
              : null,
            salesScopeId: n.salesScopeId ? String(n.salesScopeId) : null,
            stationScopeCode: n.stationScopeCode
              ? String(n.stationScopeCode)
              : null,
            category: String(n.category ?? "orders"),
            severity: String(n.severity ?? "normal"),
            titleAr: String(n.titleAr ?? "إشعار مستورد"),
            messageAr: String(n.messageAr ?? ""),
            orderCode: n.orderCode ? String(n.orderCode) : null,
            doorCode: n.doorCode ? String(n.doorCode) : null,
            revisionCode: n.revisionCode ? String(n.revisionCode) : null,
            sourceLabelAr: String(n.sourceLabelAr ?? "استيراد JSON"),
            actionType: String(n.actionType ?? "OPEN_ORDER"),
            actionLabelAr: String(n.actionLabelAr ?? "عرض التفاصيل"),
            actionTarget: String(n.actionTarget ?? "/orders"),
            requiresAction: Boolean(n.requiresAction),
            actionState: String(n.actionState ?? "OPEN"),
            isSimulated: true,
            readAt: n.readAt ? new Date(String(n.readAt)) : null,
            source: "IMPORTED_JSON",
          },
        });
        notifIdSet.add(nid);
        importedNotifications += 1;
      }

      // 4. Import non-duplicate attempts (mark any imported SENT_EXAMPLE explicitly as unverified!)
      for (const a of validation.parsed.deliveryAttempts) {
        const aid = String(a.attemptId);
        if (attemptIdSet.has(aid)) {
          skippedDuplicates += 1;
          continue;
        }
        const status = String(a.status);
        const isSentExample = status === "SENT_EXAMPLE";
        await prisma.commsMessageAttempt.create({
          data: {
            attemptId: aid,
            idempotencyLogicalKey: String(
              a.idempotencyLogicalKey ?? `IMPORTED::${aid}`
            ),
            eventId: String(a.eventId ?? "EVT-IMPORTED"),
            eventType: String(a.eventType ?? "order.submitted"),
            templateId: String(a.templateId ?? "TPL-IMPORTED"),
            templateCode: String(a.templateCode ?? "WA-IMPORTED"),
            templateNameAr: String(a.templateNameAr ?? "قالب مستورد"),
            templateVersionId: String(a.templateVersionId ?? "V1"),
            recipientRef: String(a.recipientRef ?? "IMPORTED"),
            recipientNameAr: String(a.recipientNameAr ?? "مستلم مستورد"),
            recipientMaskedContact: maskContactForExport(
              String(a.recipientMaskedContact ?? "")
            ),
            recipientType: String(a.recipientType ?? "CUSTOMER"),
            orderCode: String(a.orderCode),
            renderedMessage: String(a.renderedMessage),
            channel: isSentExample
              ? "WHATSAPP_HISTORICAL_EXAMPLE"
              : "WHATSAPP_SIMULATION",
            mode: isSentExample ? "HISTORICAL_EXAMPLE" : "SIMULATION",
            status,
            failureReasonCode: a.failureReasonCode
              ? String(a.failureReasonCode)
              : null,
            failureReasonAr: a.failureReasonAr ? String(a.failureReasonAr) : null,
            resultSourceAr: isSentExample
              ? `${HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR} (سجل مستورد غير موثق خادمياً)`
              : String(a.resultSourceAr ?? "محاولة مستوردة من JSON"),
            initiatedById: String(a.initiatedById ?? actor.userId),
            initiatedByName: String(a.initiatedByName ?? actor.fullName),
            initiatedByRole: String(a.initiatedByRole ?? actor.roleId),
            previousAttemptId: a.previousAttemptId
              ? String(a.previousAttemptId)
              : null,
            retryReasonAr: a.retryReasonAr ? String(a.retryReasonAr) : null,
            isHistoricalExample: isSentExample,
            source: "IMPORTED_JSON",
          },
        });
        attemptIdSet.add(aid);
        importedAttempts += 1;
      }

      await recordCommsAudit({
        action: "DATA_IMPORTED",
        entityType: "IMPORT",
        entityId: makeCode("IMP"),
        actor,
        nextValueAr: `استيراد: ${importedTemplates} قالب، ${importedVersions} إصدار، ${importedNotifications} إشعار، ${importedAttempts} محاولة (تخطي ${skippedDuplicates} سجل مكرر)`,
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        importSummary: {
          importedTemplates,
          importedVersions,
          importedNotifications,
          importedAttempts,
          skippedDuplicates,
          warnings: validation.warnings,
        },
        messageAr: `اكتمل استيراد JSON بأمان: أُضيف ${importedTemplates} قالب، ${importedVersions} إصدار، ${importedNotifications} إشعار، ${importedAttempts} محاولة، وتُخطّي ${skippedDuplicates} سجل مكرر دون استبدال صامت.`,
      };
    }

    // =========================================================================
    // 10. Safe Demo Reset (Rule 3.5 — Preserves LIVE User Records!)
    // =========================================================================
    case "RESET_DEMO_DATA": {
      assertTemplateManagementAllowed(actor);
      seedPromise = null;
      await seedNotificationsData(prisma, true);

      await recordCommsAudit({
        action: "DEMO_RESET",
        entityType: "DEMO",
        entityId: "RESET",
        actor,
        nextValueAr:
          "إعادة ضبط بيانات العرض التجريبي مع الحفاظ على السجلات الحية المنشأة من المستخدم",
        source: "DEMO_TOOL",
      });

      const workspace = await getNotificationsWorkspace(actor.roleId, actor.userId);
      return {
        workspace,
        messageAr:
          "تمت إعادة ضبط بيانات العرض التجريبي بنجاح مع الإبقاء على القوالب والمحاولات الحية.",
      };
    }
  }
}

export { evaluateOrderEventEligibility };
