import { CPQ_VAT_RATE } from "@/domain/cpq/config";
import { ORDER_DETAIL_ROLE_PERMISSIONS } from "./constants";
import type {
  DoorJourneyOperation,
  Order360DerivedMetrics,
  Order360Dto,
  OrderDetailRoleKey,
} from "./types";

/**
 * Single Source of Truth aggregator for Order 360° metrics.
 * Guarantees Header, Doors Tab, Payments Tab, and Account Statement NEVER contradict each other!
 */
export function computeOrder360Metrics(order: Order360Dto): Order360DerivedMetrics {
  let readyDoors = 0;
  let inStationDoors = 0;
  let waitingDoors = 0;
  let heldDoors = 0;
  let reworkDoors = 0;

  for (const d of order.doorUnits) {
    if (d.status === "READY") readyDoors += 1;
    else if (d.status === "IN_STATION") inStationDoors += 1;
    else if (d.status === "ON_HOLD") heldDoors += 1;
    else if (d.status === "REWORK") reworkDoors += 1;
    else waitingDoors += 1;
  }

  const orderedDoorsFromLines = order.lines.reduce(
    (sum, l) => sum + (Number.isFinite(l.quantity) ? Math.max(0, l.quantity) : 0),
    0
  );
  const totalDoors =
    order.doorUnits.length > 0 ? order.doorUnits.length : orderedDoorsFromLines;
  const readinessPct =
    totalDoors > 0 ? Number(((readyDoors / totalDoors) * 100).toFixed(1)) : 0;

  const subtotalHalala = order.lines.reduce((s, l) => s + l.lineTotalHalala, 0);
  const vatHalala = Math.round(subtotalHalala * CPQ_VAT_RATE);
  const totalHalala = subtotalHalala + vatHalala;

  let confirmedPaidHalala = 0;
  let pendingPaymentsHalala = 0;
  let rejectedPaymentsHalala = 0;

  for (const p of order.payments) {
    if (p.status === "CONFIRMED") confirmedPaidHalala += p.amountHalala;
    else if (p.status === "PENDING_VERIFICATION" || p.status === "RECORDED") {
      pendingPaymentsHalala += p.amountHalala;
    } else if (p.status === "REJECTED" || p.status === "CANCELLED") {
      rejectedPaymentsHalala += p.amountHalala;
    }
  }

  // STRICT FINANCIAL RULE: Confirmed unpaid balance NEVER subtracts pending unverified payments!
  const outstandingBalanceHalala = Math.max(0, totalHalala - confirmedPaidHalala);

  const openStockShortagesCount = order.stockAlerts.filter(
    (a) => a.status !== "RESOLVED_RECEIVED"
  ).length;
  const activeRevisionsCount = order.revisions.filter(
    (r) => r.status === "SUBMITTED" || r.status === "UNDER_REVIEW" || r.status === "DRAFT"
  ).length;

  return {
    totalLines: order.lines.length,
    totalDoors,
    readyDoors,
    inStationDoors,
    waitingDoors,
    heldDoors,
    reworkDoors,
    readinessPct,
    subtotalHalala,
    vatHalala,
    totalHalala,
    confirmedPaidHalala,
    pendingPaymentsHalala,
    rejectedPaymentsHalala,
    outstandingBalanceHalala,
    openStockShortagesCount,
    activeRevisionsCount,
  };
}

/**
 * Computes real operation duration, variance vs reference minutes, and ongoing elapsed minutes.
 * Strictly NEVER fabricates completion times for ongoing operations!
 */
export function computeDoorOperationMetrics(
  op: DoorJourneyOperation,
  now: Date = new Date()
): {
  isOngoing: boolean;
  actualMinutes: number;
  varianceMinutes: number;
  varianceLabelAr: string;
} {
  const startMs = new Date(op.startedAt).getTime();
  const isOngoing = !op.completedAt;
  const endMs = op.completedAt ? new Date(op.completedAt).getTime() : now.getTime();

  const actualMinutes =
    Number.isFinite(startMs) && Number.isFinite(endMs)
      ? Math.max(1, Math.round((endMs - startMs) / 60_000))
      : op.referenceMinutes;

  const varianceMinutes = actualMinutes - op.referenceMinutes;
  let varianceLabelAr = "مطابق للمدة المرجعية";
  if (isOngoing) {
    varianceLabelAr = `جارية الآن (${actualMinutes} د منقضية)`;
  } else if (varianceMinutes > 0) {
    varianceLabelAr = `+${varianceMinutes} دقيقة فوق المدة المرجعية`;
  } else if (varianceMinutes < 0) {
    varianceLabelAr = `${Math.abs(varianceMinutes)} دقيقة أسرع من المرجعية`;
  }

  return {
    isOngoing,
    actualMinutes,
    varianceMinutes,
    varianceLabelAr,
  };
}

/**
 * Computes contextual action eligibility from BOTH Order Status and User Role!
 * Prevents approving an order already IN_PRODUCTION (ORD-2026-0042) or bypassing permissions.
 */
export function getContextualOrderActions(
  order: Order360Dto,
  role: OrderDetailRoleKey
): {
  canApproveNow: boolean;
  canRequestCorrectionNow: boolean;
  canOpenRevisionNow: boolean;
  canRecordPaymentNow: boolean;
  canConfirmPendingPaymentsNow: boolean;
  canPrintSummary: boolean;
  canViewProduction: boolean;
} {
  const perms = ORDER_DETAIL_ROLE_PERMISSIONS[role];
  const isTerminal =
    order.status === "DELIVERED" ||
    order.status === "CANCELLED" ||
    order.status === "REJECTED";

  return {
    // STRICT: Only when status === AWAITING_APPROVAL AND role === factory_manager!
    canApproveNow:
      perms.canApproveOrder && order.status === "AWAITING_APPROVAL",
    canRequestCorrectionNow:
      perms.canRequestCorrection &&
      ["SUBMITTED", "IN_REVIEW", "AWAITING_APPROVAL"].includes(order.status),
    canOpenRevisionNow: perms.canCreateRevision && !isTerminal,
    canRecordPaymentNow: perms.canRecordPayment && !isTerminal,
    canConfirmPendingPaymentsNow:
      perms.canConfirmPayment &&
      order.payments.some(
        (p) => p.status === "PENDING_VERIFICATION" || p.status === "RECORDED"
      ),
    canPrintSummary: true,
    canViewProduction: !perms.isExternal,
  };
}

/**
 * Strips internal staff comments & internal operator identifiers for external roles (distributor / customer).
 * Executed BOTH server-side and client-side so sensitive collaboration data is never leaked!
 */
export function sanitizeOrder360ForRole(
  order: Order360Dto,
  role: OrderDetailRoleKey
): Order360Dto {
  const perms = ORDER_DETAIL_ROLE_PERMISSIONS[role];
  if (!perms.isExternal && perms.canViewOperatorInternals) {
    return order;
  }

  return {
    ...order,
    internalComments: perms.canViewInternalComments ? order.internalComments : [],
    auditEvents: perms.isExternal
      ? order.auditEvents.filter((e) => e.category !== "comment")
      : order.auditEvents,
    doorUnits: perms.canViewOperatorInternals
      ? order.doorUnits
      : order.doorUnits.map((d) => ({
          ...d,
          operations: d.operations.map((op) => ({
            ...op,
            operatorName: "فريق التصنيع المعتمد",
          })),
        })),
  };
}

/**
 * Safely validates and converts an imported Screen 04 / Screen 05 JSON file into an Order360Dto
 * WITHOUT fabricating fake production or quality history!
 */
export function parseImportedOrder360Json(
  rawText: string
): { ok: true; order: Order360Dto } | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errorAr: "صيغة JSON غير صالحة — تم الاحتفاظ ببيانات الطلب الحالي دون تغيير.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      errorAr: "بنية الملف لا تطابق مخطط طلبات سنديان.",
    };
  }

  const obj = parsed as Record<string, unknown>;
  const orderCode =
    (typeof obj.orderId === "string" && obj.orderId.trim()) ||
    (typeof obj.orderCode === "string" && obj.orderCode.trim()) ||
    null;

  if (!orderCode) {
    return {
      ok: false,
      errorAr: "الملف لا يحتوي على معرف الطلب (orderId / orderCode).",
    };
  }

  const custObj =
    obj.customer && typeof obj.customer === "object"
      ? (obj.customer as Record<string, unknown>)
      : null;
  const custName =
    (typeof custObj?.name === "string" && custObj.name.trim()) ||
    (typeof obj.customerName === "string" && obj.customerName.trim()) ||
    "";

  if (!custName) {
    return {
      ok: false,
      errorAr: "الملف لا يحتوي على بيانات اسم العميل.",
    };
  }

  const rawLines = Array.isArray(obj.lines) ? obj.lines : [];
  if (rawLines.length === 0) {
    return {
      ok: false,
      errorAr: "الملف المستورد لا يحتوي على مصفوفة بنود (lines).",
    };
  }

  const nowIso = new Date().toISOString();
  const lines = rawLines.map((rl, idx) => {
    const l = rl as Record<string, unknown>;
    const qty = Math.max(1, Number(l.quantity ?? 1));
    const cfg = (l.configuration ?? {}) as Record<string, unknown>;
    const ps = (l.pricingSnapshot ?? {}) as Record<string, unknown>;
    const unitTotal = Number(ps.unitTotalHalala ?? 180000);
    const lineTotal = Number(ps.lineTotalHalala ?? unitTotal * qty);
    return {
      lineId: typeof l.lineId === "string" ? l.lineId : `LN-0${idx + 1}`,
      quantity: qty,
      locationNote: typeof l.locationNote === "string" ? l.locationNote : "",
      notes: typeof l.notes === "string" ? l.notes : "",
      unitTotalHalala: Number.isFinite(unitTotal) ? unitTotal : 180000,
      lineTotalHalala: Number.isFinite(lineTotal) ? lineTotal : 180000 * qty,
      configuration: {
        leafType: (cfg.leafType === "double" ? "double" : "single") as "single" | "double",
        openingWidthMm: Number(cfg.openingWidthMm ?? 900),
        openingHeightMm: Number(cfg.openingHeightMm ?? 2100),
        wallThicknessMm: Number(cfg.wallThicknessMm ?? 150),
        model: (cfg.model === "LINE-H" || cfg.model === "GLASS-S" ? cfg.model : "FLAT") as "FLAT" | "LINE-H" | "GLASS-S",
        color: (typeof cfg.color === "string" ? cfg.color : "light_oak") as Order360Dto["lines"][0]["configuration"]["color"],
        hingeSide: (cfg.hingeSide === "left" ? "left" : "right") as "right" | "left",
        swingDirection: (cfg.swingDirection === "pull" ? "pull" : "push") as "push" | "pull",
        frameOption: (cfg.frameOption === "without_frame" ? "without_frame" : "with_frame") as "with_frame" | "without_frame",
        architraveOption: (cfg.architraveOption === "none" || cfg.architraveOption === "one_side" ? cfg.architraveOption : "both_sides") as "none" | "one_side" | "both_sides",
        lockType: (cfg.lockType === "privacy" || cfg.lockType === "special_heavy" ? cfg.lockType : "standard") as "standard" | "privacy" | "special_heavy",
      },
    };
  });

  // Build individual door units WITHOUT fabricating fake production history!
  const doorUnits: Order360Dto["doorUnits"] = [];
  let seq = 1;
  for (const line of lines) {
    for (let i = 0; i < line.quantity; i += 1) {
      doorUnits.push({
        doorCode: `${orderCode}-D${String(seq).padStart(2, "0")}`,
        lineId: line.lineId,
        modelCode: line.configuration.model,
        colorCode: line.configuration.color,
        colorNameAr: line.configuration.color,
        widthMm: line.configuration.openingWidthMm,
        heightMm: line.configuration.openingHeightMm,
        wallThicknessMm: line.configuration.wallThicknessMm,
        status: "WAITING_PRODUCTION",
        currentStation: "CLADDING",
        stationStates: {
          CLADDING: "NOT_STARTED",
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
        operations: [], // Honestly empty for commercial-only imported order!
      });
      seq += 1;
    }
  }

  const advPay =
    obj.advancePayment && typeof obj.advancePayment === "object"
      ? (obj.advancePayment as Record<string, unknown>)
      : null;
  const advAmount = Number(advPay?.amountHalala ?? 0);
  const payments: Order360Dto["payments"] =
    advAmount > 0
      ? [
          {
            paymentRef: `PAY-IMP-${orderCode.slice(-4)}`,
            amountHalala: advAmount,
            method:
              advPay?.method === "cash_with_rep" || advPay?.method === "pos_mada"
                ? advPay.method
                : "bank_transfer",
            methodLabelAr:
              advPay?.method === "cash_with_rep"
                ? "نقد مع المندوب"
                : advPay?.method === "pos_mada"
                  ? "شبكة / نقاط بيع"
                  : "تحويل بنكي",
            recordedAt: typeof obj.submittedAt === "string" ? obj.submittedAt : nowIso,
            recordedBy: typeof obj.salesRepName === "string" ? obj.salesRepName : "استيراد JSON",
            repName: typeof obj.salesRepName === "string" ? obj.salesRepName : null,
            status: "PENDING_VERIFICATION",
            confirmedAt: null,
            confirmedBy: null,
            receiptFileName: null,
            notesAr: "دفعة مقدمة مستوردة من الشاشة 04 — بانتظار التحقق.",
          },
        ]
      : [];

  const order: Order360Dto = {
    schemaVersion: "1.0.0",
    orderCode,
    status: "SUBMITTED",
    customer: {
      name: custName,
      mobile: typeof custObj?.mobile === "string" ? custObj.mobile : "",
      city: typeof custObj?.city === "string" ? custObj.city : "الرياض",
      address: typeof custObj?.address === "string" ? custObj.address : "",
      projectName: typeof obj.notes === "string" ? obj.notes.slice(0, 70) : null,
    },
    distributorName: typeof obj.distributorName === "string" ? obj.distributorName : null,
    salesRepId: null,
    salesRepName: typeof obj.salesRepName === "string" ? obj.salesRepName : null,
    orderCreatedAt: typeof obj.submittedAt === "string" ? obj.submittedAt : nowIso,
    submittedAt: typeof obj.submittedAt === "string" ? obj.submittedAt : nowIso,
    approvedAt: null,
    plannedDeliveryAt: null,
    deliveredAt: null,
    lifecycleStages: [
      {
        stageCode: "DRAFT",
        labelAr: "مسودة",
        state: "completed",
        occurredAt: nowIso,
        actorName: "استيراد JSON",
        actorRole: "تجاري",
        notesAr: "تم استيراد بيانات المسودة من ملف JSON.",
      },
      {
        stageCode: "SUBMITTED",
        labelAr: "مرسل",
        state: "current",
        occurredAt: typeof obj.submittedAt === "string" ? obj.submittedAt : nowIso,
        actorName: typeof obj.salesRepName === "string" ? obj.salesRepName : "النظام",
        actorRole: "مقدم الطلب",
        notesAr: "الطلب مستورد ببيانات تجارية فقط — لا توجد سجلات إنتاج بعد.",
      },
      { stageCode: "IN_REVIEW", labelAr: "قيد المراجعة", state: "upcoming", occurredAt: null, actorName: null, actorRole: null, notesAr: null },
      { stageCode: "AWAITING_APPROVAL", labelAr: "بانتظار الاعتماد", state: "upcoming", occurredAt: null, actorName: null, actorRole: null, notesAr: null },
      { stageCode: "APPROVED", labelAr: "معتمد", state: "upcoming", occurredAt: null, actorName: null, actorRole: null, notesAr: null },
      { stageCode: "IN_PRODUCTION", labelAr: "قيد الإنتاج", state: "upcoming", occurredAt: null, actorName: null, actorRole: null, notesAr: null },
      { stageCode: "READY", labelAr: "جاهز", state: "upcoming", occurredAt: null, actorName: null, actorRole: null, notesAr: null },
      { stageCode: "DELIVERED", labelAr: "تم التسليم", state: "upcoming", occurredAt: null, actorName: null, actorRole: null, notesAr: null },
    ],
    lines,
    doorUnits,
    approvedSpec: {
      activeVersion: {
        versionId: `SPEC-${orderCode}-PRE`,
        revisionCode: "R00 (غير معتمدة بعد)",
        status: "ACTIVE",
        approvedAt: nowIso,
        approvedBy: "بانتظار الاعتماد الإداري",
        effectiveNoteAr: "نسخة مواصفات مبدئية مستوردة من الشاشة 04 قبل الاعتماد.",
        lines,
      },
      previousVersions: [],
    },
    revisions: [],
    payments,
    attachments: [],
    documents: [
      {
        id: "doc-stmt",
        docType: "account_statement",
        titleAr: "كشف الحساب المبدئي",
        referenceCode: `STMT-${orderCode}`,
        createdAt: nowIso,
        statusAr: "تقديري قبل الاعتماد",
        summaryAr: "ملخص مبدئي لقيمة الطلب المستورد والدفعات المسجلة.",
        linkedRoute: null,
      },
    ],
    customerNotifications: [],
    internalComments: [],
    auditEvents: [
      {
        eventId: `AUD-IMP-${Date.now()}`,
        category: "status",
        titleAr: `استيراد الطلب ${orderCode} من ملف JSON`,
        descriptionAr: "تم استيراد بيانات الطلب التجارية دون اختلاق سجلات إنتاج أو جودة.",
        actorName: "استيراد محلي",
        actorRoleAr: "مستخدم النظام",
        occurredAt: nowIso,
        entityRef: orderCode,
        beforeValueAr: null,
        afterValueAr: "مرسل",
      },
    ],
    stockAlerts: [],
  };

  return { ok: true, order };
}
