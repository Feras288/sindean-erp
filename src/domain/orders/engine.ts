import { formatSarFromHalala } from "@/domain/cpq/config";
import {
  DOOR_UNIT_STATUS_META,
  ORDER_STATUS_META,
  ORDERS_ROLE_CONFIG,
  STAGNATION_THRESHOLD_HOURS,
  formatRiyadhShortDate,
  toRiyadhDateKey,
} from "./constants";
import type {
  EnrichedManagedOrder,
  KanbanDropResult,
  ManagedOrderDoorUnit,
  ManagedOrderDto,
  ManagedOrderStatus,
  OrdersFilterState,
  OrdersRoleKey,
  OrdersSortField,
  OrdersSummaryCounters,
} from "./types";

/**
 * STRICT ROLE SCOPE FILTER — MUST RUN FIRST before KPIs, Search, Filters,
 * Saved Views, Kanban, Calendar, Preview, Print, and CSV Export!
 */
export function applyRoleScope(
  orders: ManagedOrderDto[],
  role: OrdersRoleKey,
  repIdOverride?: string | null
): ManagedOrderDto[] {
  if (role !== "sales_rep") return orders;
  const activeRepId = repIdOverride ?? ORDERS_ROLE_CONFIG.sales_rep.repId;
  if (!activeRepId) return [];
  return orders.filter((o) => o.salesRepId === activeRepId);
}

export function isOrderVisibleInScope(
  order: ManagedOrderDto,
  role: OrdersRoleKey,
  repIdOverride?: string | null
): boolean {
  if (role !== "sales_rep") return true;
  const activeRepId = repIdOverride ?? ORDERS_ROLE_CONFIG.sales_rep.repId;
  return Boolean(activeRepId && order.salesRepId === activeRepId);
}

/**
 * Derives ALL unit progress, confirmed financial balance, overdue, stagnation,
 * payment due, and problem indicators strictly from order & door data.
 */
export function computeOrderDerivedMetrics(
  order: ManagedOrderDto,
  now: Date = new Date()
): EnrichedManagedOrder["metrics"] {
  let readyDoors = 0;
  let inStationDoors = 0;
  let waitingDoors = 0;
  let heldDoors = 0;
  let reworkDoors = 0;

  for (const d of order.doors) {
    if (d.status === "READY") readyDoors += 1;
    else if (d.status === "IN_STATION") inStationDoors += 1;
    else if (d.status === "ON_HOLD") heldDoors += 1;
    else if (d.status === "REWORK") reworkDoors += 1;
    else waitingDoors += 1;
  }

  const totalDoors = Math.max(order.totalDoors, order.doors.length);
  const readinessPct =
    totalDoors > 0 ? Number(((readyDoors / totalDoors) * 100).toFixed(1)) : 0;

  // STRICT FINANCIAL RULE: Outstanding balance = total - CONFIRMED payments ONLY!
  // Pending cash-with-rep or unverified transfers are NEVER subtracted!
  const outstandingBalanceHalala = Math.max(
    0,
    order.totalHalala - Math.max(0, order.confirmedPaymentsHalala)
  );

  const todayRiyadhKey = toRiyadhDateKey(now);
  const deliveryKey = order.deliveryDate ? toRiyadhDateKey(order.deliveryDate) : "";

  const isTerminalNonActive =
    order.status === "DELIVERED" ||
    order.status === "CANCELLED" ||
    order.status === "REJECTED";

  // Overdue ONLY when delivery date exists, has passed in Riyadh time, and NOT delivered/cancelled/rejected!
  const isOverdue = Boolean(
    deliveryKey && !isTerminalNonActive && deliveryKey < todayRiyadhKey
  );

  const deliveredKey = order.deliveredAt ? toRiyadhDateKey(order.deliveredAt) : "";
  const isDeliveredLate = Boolean(
    order.status === "DELIVERED" && deliveryKey && deliveredKey && deliveredKey > deliveryKey
  );

  // Stagnation: active workflow order (excludes DRAFT & terminal states) with >= 48h since last activity
  const lastActMs = new Date(order.lastActivityAt).getTime();
  const hoursSinceLastActivity = Number.isFinite(lastActMs)
    ? Math.max(0, Math.floor((now.getTime() - lastActMs) / 3_600_000))
    : 0;

  const isStagnant =
    !isTerminalNonActive &&
    order.status !== "DRAFT" &&
    hoursSinceLastActivity >= STAGNATION_THRESHOLD_HOURS;

  // Payment Due: ONLY when confirmed unpaid balance > 0 AND explicit paymentDueDate <= today!
  const dueDateKey = order.paymentDueDate ? toRiyadhDateKey(order.paymentDueDate) : "";
  const isPaymentDue = Boolean(
    outstandingBalanceHalala > 0 &&
      dueDateKey &&
      dueDateKey <= todayRiyadhKey &&
      order.status !== "CANCELLED" &&
      order.status !== "REJECTED" &&
      order.status !== "DRAFT"
  );

  const problemReasonsAr: string[] = [];
  if (isOverdue) problemReasonsAr.push("تجاوز موعد التسليم المستهدف (متأخر)");
  if (isStagnant)
    problemReasonsAr.push(
      `لا يوجد نشاط تشغيلي منذ ${hoursSinceLastActivity} ساعة (راكد > ${STAGNATION_THRESHOLD_HOURS} ساعة)`
    );
  if (heldDoors > 0) problemReasonsAr.push(`${heldDoors} باب متوقف في التصنيع`);
  if (reworkDoors > 0) problemReasonsAr.push(`${reworkDoors} باب تحت إعادة العمل`);
  if (order.hasQualityIssue) problemReasonsAr.push("ملاحظة فحص جودة مفتوحة");
  if (order.hasRevisionPending) problemReasonsAr.push("مراجعة مواصفات معلقة");
  if (order.status === "CORRECTION_REQUIRED")
    problemReasonsAr.push("مطلوب تصحيح بيانات أو مواصفات الطلب");

  return {
    readyDoors,
    inStationDoors,
    waitingDoors,
    heldDoors,
    reworkDoors,
    readinessPct,
    outstandingBalanceHalala,
    isOverdue,
    isDeliveredLate,
    isStagnant,
    hoursSinceLastActivity,
    isPaymentDue,
    hasProblem: problemReasonsAr.length > 0,
    problemReasonsAr,
  };
}

export function enrichOrders(
  orders: ManagedOrderDto[],
  now: Date = new Date()
): EnrichedManagedOrder[] {
  return orders.map((o) => ({
    ...o,
    metrics: computeOrderDerivedMetrics(o, now),
  }));
}

export function computeSummaryCounters(
  scopedEnriched: EnrichedManagedOrder[]
): OrdersSummaryCounters {
  let awaitingApproval = 0;
  let inProduction = 0;
  let overdue = 0;
  let withProblem = 0;

  for (const o of scopedEnriched) {
    if (o.status === "AWAITING_APPROVAL") awaitingApproval += 1;
    if (o.status === "IN_PRODUCTION") inProduction += 1;
    if (o.metrics.isOverdue) overdue += 1;
    if (o.metrics.hasProblem) withProblem += 1;
  }

  return {
    totalInScope: scopedEnriched.length,
    awaitingApproval,
    inProduction,
    overdue,
    withProblem,
  };
}

/**
 * Single Unified Query Engine powering Table, Kanban, AND Calendar simultaneously!
 * Combines Search + Multi-Status (OR) + Distributor + Rep + Created Date Range + Problem/Overdue/PaymentDue (AND).
 */
export function queryOrders(params: {
  scopedOrders: EnrichedManagedOrder[];
  filters: OrdersFilterState;
  sortBy: OrdersSortField;
  sortDir: "asc" | "desc";
  role: OrdersRoleKey;
  activeRepId?: string | null;
  now?: Date;
}): EnrichedManagedOrder[] {
  const { scopedOrders, filters, sortBy, sortDir, role, activeRepId } = params;
  const now = params.now ?? new Date();
  const q = filters.search.trim().toLowerCase();

  const todayKey = toRiyadhDateKey(now);
  const sevenDaysAgoMs = now.getTime() - 7 * 86_400_000;
  const thirtyDaysAgoMs = now.getTime() - 30 * 86_400_000;

  const filtered = scopedOrders.filter((o) => {
    // Saved View: "طلباتي"
    if (filters.onlyMyOrders) {
      if (role === "sales_rep") {
        if (activeRepId && o.salesRepId !== activeRepId) return false;
      } else if (role === "coordinator") {
        // Coordinator operational ownership: submitted / in_review / correction / awaiting_approval
        if (
          ![
            "SUBMITTED",
            "IN_REVIEW",
            "CORRECTION_REQUIRED",
            "AWAITING_APPROVAL",
          ].includes(o.status)
        ) {
          return false;
        }
      } else {
        // Factory manager priority focus: awaiting approval, in production, or has problem
        if (
          o.status !== "AWAITING_APPROVAL" &&
          o.status !== "IN_PRODUCTION" &&
          !o.metrics.hasProblem
        ) {
          return false;
        }
      }
    }

    // Multi-status (OR inside statuses)
    if (filters.statuses.length > 0 && !filters.statuses.includes(o.status)) {
      return false;
    }

    // Distributor filter
    if (
      filters.distributor !== "ALL" &&
      (o.distributorName ?? "") !== filters.distributor
    ) {
      return false;
    }

    // Sales Rep filter (only meaningful when not already forced by sales_rep scope)
    if (
      filters.salesRepId !== "ALL" &&
      (o.salesRepId ?? "") !== filters.salesRepId
    ) {
      return false;
    }

    // Created Date Range (strictly orderCreatedAt, NEVER deliveryDate!)
    if (filters.datePreset !== "all") {
      const createdDate = new Date(o.orderCreatedAt);
      const createdKey = toRiyadhDateKey(createdDate);
      if (filters.datePreset === "today") {
        if (createdKey !== todayKey) return false;
      } else if (filters.datePreset === "last_7d") {
        if (createdDate.getTime() < sevenDaysAgoMs) return false;
      } else if (filters.datePreset === "last_30d") {
        if (createdDate.getTime() < thirtyDaysAgoMs) return false;
      } else if (filters.datePreset === "custom") {
        if (filters.customDateFrom && createdKey < filters.customDateFrom) {
          return false;
        }
        if (filters.customDateTo && createdKey > filters.customDateTo) {
          return false;
        }
      }
    }

    // Operational exception & payment due flags
    if (filters.onlyWithProblem && !o.metrics.hasProblem) return false;
    if (filters.onlyOverdue && !o.metrics.isOverdue) return false;
    if (filters.onlyPaymentDue && !o.metrics.isPaymentDue) return false;

    // Live Search: Order Code, Customer, Distributor, Sales Rep, OR Door Code!
    if (q) {
      const hay = [
        o.orderCode,
        o.customerName,
        o.distributorName ?? "",
        o.salesRepName ?? "",
        o.projectName ?? "",
        o.customerCity,
      ]
        .join(" ")
        .toLowerCase();
      const matchesDoor = o.doors.some((d) =>
        d.doorCode.toLowerCase().includes(q)
      );
      if (!hay.includes(q) && !matchesDoor) return false;
    }

    return true;
  });

  const dir = sortDir === "asc" ? 1 : -1;
  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (sortBy) {
      case "orderCreatedAt":
        cmp =
          new Date(a.orderCreatedAt).getTime() -
          new Date(b.orderCreatedAt).getTime();
        break;
      case "deliveryDate": {
        const ta = a.deliveryDate
          ? new Date(a.deliveryDate).getTime()
          : Number.POSITIVE_INFINITY;
        const tb = b.deliveryDate
          ? new Date(b.deliveryDate).getTime()
          : Number.POSITIVE_INFINITY;
        cmp = ta - tb;
        break;
      }
      case "totalHalala":
        cmp = a.totalHalala - b.totalHalala;
        break;
      case "totalDoors":
        cmp = a.totalDoors - b.totalDoors;
        break;
      case "readinessPct":
        cmp = a.metrics.readinessPct - b.metrics.readinessPct;
        break;
      case "statusRank":
        cmp =
          ORDER_STATUS_META[a.status].rank - ORDER_STATUS_META[b.status].rank;
        break;
    }
    if (cmp !== 0) return cmp * dir;
    return a.orderCode.localeCompare(b.orderCode);
  });
}

/**
 * Read-Only Kanban Drop Evaluator (NEVER mutates order status!).
 * Always bounces the card back with an explicit workflow rule explanation.
 */
export function evaluateKanbanDropAttempt(
  order: ManagedOrderDto,
  targetStatus: ManagedOrderStatus
): KanbanDropResult {
  const fromMeta = ORDER_STATUS_META[order.status];
  const toMeta = ORDER_STATUS_META[targetStatus];

  if (order.status === targetStatus) {
    return {
      allowed: false,
      titleAr: "الطلب في هذه الحالة بالفعل",
      messageAr: `الطلب ${order.orderCode} موجود بالفعل ضمن حالة «${fromMeta.labelAr}».`,
      isWorkflowViolation: false,
    };
  }

  // Specific business-rule explanations when attempting disallowed jumps
  if (
    targetStatus === "IN_PRODUCTION" &&
    ["DRAFT", "SUBMITTED", "IN_REVIEW", "CORRECTION_REQUIRED", "AWAITING_APPROVAL"].includes(
      order.status
    )
  ) {
    return {
      allowed: false,
      titleAr: "انتقال غير مسموح وفق سير العمل",
      messageAr: "لا يمكن بدء الإنتاج قبل استكمال المراجعة والاعتماد.",
      isWorkflowViolation: true,
    };
  }

  if (targetStatus === "DELIVERED" && order.status !== "READY") {
    return {
      allowed: false,
      titleAr: "انتقال غير مسموح وفق سير العمل",
      messageAr:
        "لا يمكن تسجيل تسليم الطلب قبل اكتمال تصنيع جميع أبوابه واجتياز فحص الجودة (حالة جاهز).",
      isWorkflowViolation: true,
    };
  }

  if (targetStatus === "READY" && order.status !== "IN_PRODUCTION") {
    return {
      allowed: false,
      titleAr: "انتقال غير مسموح وفق سير العمل",
      messageAr:
        "لا يصبح الطلب جاهزاً قبل إتمام التصنيع في المحطات الخمس واجتياز بوابة الجودة النهائية.",
      isWorkflowViolation: true,
    };
  }

  if (
    order.status === "DELIVERED" ||
    order.status === "CANCELLED" ||
    order.status === "REJECTED"
  ) {
    return {
      allowed: false,
      titleAr: "حالة ختامية مغلقة",
      messageAr: `الطلب ${order.orderCode} في حالة ختامية («${fromMeta.labelAr}») ولا يمكن نقله إلى «${toMeta.labelAr}».`,
      isWorkflowViolation: true,
    };
  }

  const isWorkflowPossible = fromMeta.workflowNext.includes(targetStatus);
  if (isWorkflowPossible) {
    return {
      allowed: false,
      titleAr: "لوحة الكانبان للعرض فقط",
      messageAr:
        "لوحة الكانبان للعرض فقط. استخدم إجراءات الطلب المعتمدة لتغيير حالته.",
      isWorkflowViolation: false,
    };
  }

  return {
    allowed: false,
    titleAr: "تجاوز مراحل إلزامية غير مسموح",
    messageAr: `لا يمكن الانتقال المباشر من «${fromMeta.labelAr}» إلى «${toMeta.labelAr}»؛ يجب اتباع مسار الاعتماد والتشغيل الرسمي.`,
    isWorkflowViolation: true,
  };
}

/**
 * Escapes CSV cell values safely according to RFC 4180 + Excel Formula Injection protection.
 */
export function escapeExcelSafeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Neutralize Excel/Sheets formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Exports scoped/selected orders to UTF-8 BOM CSV ready for Arabic Microsoft Excel.
 */
export function buildOrdersCsv(orders: EnrichedManagedOrder[]): string {
  const headers = [
    "رقم الطلب",
    "العميل",
    "المدينة",
    "الموزع",
    "المندوب",
    "الحالة",
    "عدد الأبواب",
    "الأبواب الجاهزة",
    "نسبة الجاهزية %",
    "الإجمالي شامل الضريبة (ر.س)",
    "الدفعات المؤكدة (ر.س)",
    "الدفعات المعلقة (ر.س)",
    "المتبقي المؤكد (ر.س)",
    "تاريخ الإنشاء",
    "موعد التسليم",
    "متأخر",
    "راكد",
    "فيه مشكلة",
  ];

  const rows = orders.map((o) => [
    o.orderCode,
    o.customerName,
    o.customerCity,
    o.distributorName ?? "—",
    o.salesRepName ?? "—",
    ORDER_STATUS_META[o.status].labelAr,
    o.totalDoors,
    o.metrics.readyDoors,
    `${o.metrics.readinessPct}%`,
    (o.totalHalala / 100).toFixed(2),
    (o.confirmedPaymentsHalala / 100).toFixed(2),
    (o.pendingPaymentsHalala / 100).toFixed(2),
    (o.metrics.outstandingBalanceHalala / 100).toFixed(2),
    formatRiyadhShortDate(o.orderCreatedAt),
    formatRiyadhShortDate(o.deliveryDate),
    o.metrics.isOverdue ? "نعم" : "لا",
    o.metrics.isStagnant ? "نعم" : "لا",
    o.metrics.hasProblem ? o.metrics.problemReasonsAr.join(" | ") : "لا",
  ]);

  const lines = [
    headers.map(escapeExcelSafeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeExcelSafeCsvCell).join(",")),
  ];

  // UTF-8 BOM for proper Arabic display in Microsoft Excel
  return `\uFEFF${lines.join("\r\n")}`;
}

/**
 * Parses an exported JSON order from Screen 04 (04-order-review) into a ManagedOrderDto preview.
 * Never fabricates missing financial values and safely detects duplicate order codes.
 */
export function parseImportedScreen04OrderJson(
  rawText: string,
  existingOrderCodes: Set<string>
):
  | { ok: true; order: ManagedOrderDto; isDuplicate: boolean }
  | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errorAr: "تعذر قراءة الملف: صيغة JSON غير صالحة. لم يتم تعديل القائمة الحالية.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      errorAr: "بنية الملف غير متوافقة مع عقد طلبات سنديان.",
    };
  }

  const obj = parsed as Record<string, unknown>;
  const rawOrderCode =
    typeof obj.orderId === "string" && obj.orderId.trim()
      ? obj.orderId.trim()
      : typeof obj.orderCode === "string" && obj.orderCode.trim()
        ? obj.orderCode.trim()
        : null;

  if (!rawOrderCode) {
    return {
      ok: false,
      errorAr: "الملف المستورد يفتقر إلى معرف الطلب (orderId / orderCode).",
    };
  }

  const customerObj =
    obj.customer && typeof obj.customer === "object"
      ? (obj.customer as Record<string, unknown>)
      : null;
  const customerName =
    (typeof customerObj?.name === "string" && customerObj.name.trim()) ||
    (typeof obj.customerName === "string" && obj.customerName.trim()) ||
    "";

  if (!customerName) {
    return {
      ok: false,
      errorAr: "الملف المستورد يفتقر إلى بيانات اسم العميل الأساسية.",
    };
  }

  const rawLines = Array.isArray(obj.lines) ? obj.lines : [];
  if (rawLines.length === 0 && !Array.isArray(obj.doors)) {
    return {
      ok: false,
      errorAr: "الملف المستورد لا يحتوي على بنود أبواب صالحة (lines).",
    };
  }

  // Convert lines into individual door units without fabricating non-existent progress
  const doors: ManagedOrderDoorUnit[] = [];
  let doorSeq = 1;
  if (rawLines.length > 0) {
    for (const rl of rawLines) {
      const l = rl as Record<string, unknown>;
      const qty = Math.max(1, Math.min(200, Math.floor(Number(l.quantity ?? 1))));
      const cfg = (l.configuration ?? {}) as Record<string, unknown>;
      const modelCode =
        cfg.model === "LINE-H" || cfg.model === "GLASS-S" ? cfg.model : "FLAT";
      const widthMm = Number(cfg.openingWidthMm ?? 900);
      const heightMm = Number(cfg.openingHeightMm ?? 2100);
      const colorNameAr =
        typeof cfg.color === "string" ? cfg.color : "بلوط فاتح";

      for (let i = 0; i < qty; i += 1) {
        doors.push({
          doorCode: `${rawOrderCode}-D${String(doorSeq).padStart(2, "0")}`,
          modelCode,
          colorNameAr,
          widthMm: Number.isFinite(widthMm) ? widthMm : 900,
          heightMm: Number.isFinite(heightMm) ? heightMm : 2100,
          status: "WAITING_PRODUCTION",
        });
        doorSeq += 1;
      }
    }
  } else if (Array.isArray(obj.doors)) {
    for (const d of obj.doors as ManagedOrderDoorUnit[]) {
      doors.push(d);
    }
  }

  const pricing =
    obj.pricingSummary && typeof obj.pricingSummary === "object"
      ? (obj.pricingSummary as Record<string, unknown>)
      : null;

  const subtotalHalala = Number(pricing?.subtotalHalala ?? obj.subtotalHalala ?? 0);
  const vatHalala = Number(pricing?.vatHalala ?? obj.vatHalala ?? 0);
  const totalHalala = Number(
    pricing?.grandTotalHalala ?? obj.totalHalala ?? subtotalHalala + vatHalala
  );
  const confirmedPaymentsHalala = Number(
    pricing?.confirmedPaidHalala ?? obj.confirmedPaymentsHalala ?? 0
  );
  const pendingPaymentsHalala = Number(
    pricing?.recordedDepositHalala ?? obj.pendingPaymentsHalala ?? 0
  );

  const statusRaw = String(obj.status ?? "submitted").toUpperCase();
  const mappedStatus: ManagedOrderStatus =
    statusRaw in ORDER_STATUS_META
      ? (statusRaw as ManagedOrderStatus)
      : "SUBMITTED";

  const salesRepName =
    typeof obj.salesRepName === "string" && obj.salesRepName.trim()
      ? obj.salesRepName.trim()
      : null;

  const salesRepId =
    salesRepName === "خالد العتيبي"
      ? "rep-khaled"
      : salesRepName === "سعد القحطاني"
        ? "rep-saad"
        : salesRepName === "عمر الغامدي"
          ? "rep-omar"
          : null;

  const submittedAt =
    typeof obj.submittedAt === "string"
      ? obj.submittedAt
      : new Date().toISOString();

  const order: ManagedOrderDto = {
    id: `imp-${rawOrderCode}`,
    orderCode: rawOrderCode,
    status: mappedStatus,
    priority: "normal",
    customerName,
    customerMobile:
      typeof customerObj?.mobile === "string" ? customerObj.mobile : "",
    customerCity:
      typeof customerObj?.city === "string" ? customerObj.city : "الرياض",
    projectName:
      typeof obj.notes === "string" && obj.notes.trim()
        ? obj.notes.trim().slice(0, 80)
        : "طلب مستورد من الشاشة 04",
    distributorName:
      typeof obj.distributorName === "string" ? obj.distributorName : null,
    salesRepId,
    salesRepName,
    totalLines: rawLines.length || 1,
    totalDoors: doors.length,
    doors,
    subtotalHalala: Number.isFinite(subtotalHalala) ? subtotalHalala : 0,
    vatHalala: Number.isFinite(vatHalala) ? vatHalala : 0,
    totalHalala: Number.isFinite(totalHalala) ? totalHalala : 0,
    confirmedPaymentsHalala: Number.isFinite(confirmedPaymentsHalala)
      ? confirmedPaymentsHalala
      : 0,
    pendingPaymentsHalala: Number.isFinite(pendingPaymentsHalala)
      ? pendingPaymentsHalala
      : 0,
    paymentDueDate: null,
    paymentNoteAr:
      pendingPaymentsHalala > 0
        ? "دفعة مسجلة من الشاشة 04 — بانتظار تأكيد الاستلام المالي"
        : null,
    orderCreatedAt: submittedAt,
    deliveryDate: null, // Never fabricate a delivery date if absent!
    deliveredAt: null,
    lastActivityAt: submittedAt,
    lastActivityTitleAr: "استيراد طلب مرسل من الشاشة 04 (مراجعة الطلب وإرساله)",
    lastActivityActor: salesRepName ?? "استيراد JSON",
    hasQualityIssue: false,
    hasRevisionPending: false,
    issueSummaryAr: null,
    source: "IMPORTED_JSON",
  };

  return {
    ok: true,
    order,
    isDuplicate: existingOrderCodes.has(rawOrderCode),
  };
}

export { DOOR_UNIT_STATUS_META, formatSarFromHalala };
