import type { Prisma } from "@prisma/client";
import { seedManagedOrdersData } from "../../../prisma/seed-orders";
import {
  DEFAULT_SAVED_VIEWS,
  ORDERS_ROLE_CONFIG,
} from "@/domain/orders/constants";
import {
  applyRoleScope,
  parseImportedScreen04OrderJson,
} from "@/domain/orders/engine";
import type {
  ManagedOrderDoorUnit,
  ManagedOrderDto,
  ManagedOrderStatus,
  OrdersFilterState,
  OrdersRoleKey,
  OrdersSortField,
  OrdersViewMode,
  OrdersWorkspaceSnapshot,
  SavedOrderViewDto,
} from "@/domain/orders/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export class OrdersDomainError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "OrdersDomainError";
    this.statusCode = statusCode;
  }
}

function mapManagedOrderRow(row: {
  id: string;
  orderCode: string;
  status: string;
  priority: string;
  customerName: string;
  customerMobile: string;
  customerCity: string;
  projectName: string | null;
  distributorName: string | null;
  salesRepId: string | null;
  salesRepName: string | null;
  totalLines: number;
  totalDoors: number;
  doorsJson: unknown;
  subtotalHalala: number;
  vatHalala: number;
  totalHalala: number;
  confirmedPaymentsHalala: number;
  pendingPaymentsHalala: number;
  paymentDueDate: Date | null;
  paymentNoteAr: string | null;
  orderCreatedAt: Date;
  deliveryDate: Date | null;
  deliveredAt: Date | null;
  lastActivityAt: Date;
  lastActivityTitleAr: string;
  lastActivityActor: string;
  hasQualityIssue: boolean;
  hasRevisionPending: boolean;
  issueSummaryAr: string | null;
  source: string;
}): ManagedOrderDto {
  return {
    id: row.id,
    orderCode: row.orderCode,
    status: row.status as ManagedOrderStatus,
    priority: row.priority as ManagedOrderDto["priority"],
    customerName: row.customerName,
    customerMobile: row.customerMobile,
    customerCity: row.customerCity,
    projectName: row.projectName,
    distributorName: row.distributorName,
    salesRepId: row.salesRepId,
    salesRepName: row.salesRepName,
    totalLines: row.totalLines,
    totalDoors: row.totalDoors,
    doors: Array.isArray(row.doorsJson)
      ? (row.doorsJson as unknown as ManagedOrderDoorUnit[])
      : [],
    subtotalHalala: row.subtotalHalala,
    vatHalala: row.vatHalala,
    totalHalala: row.totalHalala,
    confirmedPaymentsHalala: row.confirmedPaymentsHalala,
    pendingPaymentsHalala: row.pendingPaymentsHalala,
    paymentDueDate: row.paymentDueDate ? row.paymentDueDate.toISOString() : null,
    paymentNoteAr: row.paymentNoteAr,
    orderCreatedAt: row.orderCreatedAt.toISOString(),
    deliveryDate: row.deliveryDate ? row.deliveryDate.toISOString() : null,
    deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
    lastActivityAt: row.lastActivityAt.toISOString(),
    lastActivityTitleAr: row.lastActivityTitleAr,
    lastActivityActor: row.lastActivityActor,
    hasQualityIssue: row.hasQualityIssue,
    hasRevisionPending: row.hasRevisionPending,
    issueSummaryAr: row.issueSummaryAr,
    source: row.source as ManagedOrderDto["source"],
  };
}

function mapSavedViewRow(row: {
  id: string;
  viewCode: string;
  nameAr: string;
  ownerRole: string;
  isDefault: boolean;
  viewMode: string;
  filtersJson: unknown;
  sortBy: string;
  sortDir: string;
}): SavedOrderViewDto {
  return {
    id: row.id,
    viewCode: row.viewCode,
    nameAr: row.nameAr,
    ownerRole: row.ownerRole,
    isDefault: row.isDefault,
    viewMode: row.viewMode as OrdersViewMode,
    filters:
      row.filtersJson && typeof row.filtersJson === "object"
        ? (row.filtersJson as Partial<OrdersFilterState>)
        : {},
    sortBy: row.sortBy as OrdersSortField,
    sortDir: row.sortDir === "asc" ? "asc" : "desc",
  };
}

/**
 * Loads the complete Orders Management Workspace from PostgreSQL, merging any real orders
 * submitted via Screen 04 (/order-review) and strictly enforcing server-side Sales Rep scope!
 */
export async function getOrdersWorkspaceSnapshot(params: {
  role: OrdersRoleKey;
  repId?: string | null;
  requestedOrderCode?: string | null;
}): Promise<OrdersWorkspaceSnapshot> {
  const count = await prisma.managedOrder.count();
  if (count === 0) {
    if (!isAutoSeedDisabled()) {
      await seedManagedOrdersData(prisma, false);
    }
  }

  const [managedRows, submissionRows, viewRows] = await Promise.all([
    prisma.managedOrder.findMany({
      orderBy: [{ orderCreatedAt: "desc" }],
    }),
    prisma.orderSubmission.findMany({
      orderBy: [{ submittedAt: "desc" }],
      take: 30,
    }),
    prisma.savedOrderView.findMany({
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    }),
  ]);

  const allOrders: ManagedOrderDto[] = managedRows.map(mapManagedOrderRow);
  const existingCodes = new Set(allOrders.map((o) => o.orderCode));

  // Merge live orders submitted via Screen 04 (/order-review) that aren't already in ManagedOrder
  for (const sub of submissionRows) {
    if (existingCodes.has(sub.orderCode)) continue;
    existingCodes.add(sub.orderCode);

    const rawLines = Array.isArray(sub.linesSnapshotJson)
      ? (sub.linesSnapshotJson as Array<Record<string, unknown>>)
      : [];
    const doors: ManagedOrderDoorUnit[] = [];
    let seq = 1;
    for (const rl of rawLines) {
      const qty = Math.max(1, Number(rl.quantity ?? 1));
      const cfg = (rl.configuration ?? {}) as Record<string, unknown>;
      const modelCode =
        cfg.model === "LINE-H" || cfg.model === "GLASS-S" ? cfg.model : "FLAT";
      for (let i = 0; i < qty; i += 1) {
        doors.push({
          doorCode: `${sub.orderCode}-D${String(seq).padStart(2, "0")}`,
          modelCode,
          colorNameAr: String(cfg.color ?? "بلوط فاتح"),
          widthMm: Number(cfg.openingWidthMm ?? 900),
          heightMm: Number(cfg.openingHeightMm ?? 2100),
          status: "WAITING_PRODUCTION",
        });
        seq += 1;
      }
    }

    const salesRepId =
      sub.salesRepName === "خالد العتيبي"
        ? "rep-khaled"
        : sub.salesRepName === "سعد القحطاني"
          ? "rep-saad"
          : sub.salesRepName === "عمر الغامدي"
            ? "rep-omar"
            : null;

    const liveStatus: ManagedOrderStatus =
      sub.status === "IN_REVIEW" ||
      sub.status === "CORRECTION_REQUIRED" ||
      sub.status === "AWAITING_APPROVAL" ||
      sub.status === "APPROVED" ||
      sub.status === "IN_PRODUCTION" ||
      sub.status === "READY" ||
      sub.status === "DELIVERED" ||
      sub.status === "REJECTED" ||
      sub.status === "CANCELLED"
        ? (sub.status as ManagedOrderStatus)
        : "SUBMITTED";

    allOrders.unshift({
      id: `sub-${sub.id}`,
      orderCode: sub.orderCode,
      status: liveStatus,
      priority: "normal",
      customerName: sub.customerName,
      customerMobile: sub.customerMobile,
      customerCity: sub.customerCity,
      projectName: sub.notes ? sub.notes.slice(0, 70) : "طلب مرسل من الشاشة 04",
      distributorName: sub.distributorName,
      salesRepId,
      salesRepName: sub.salesRepName,
      totalLines: sub.totalLines,
      totalDoors: sub.totalDoors,
      doors,
      subtotalHalala: sub.subtotalHalala,
      vatHalala: sub.vatHalala,
      totalHalala: sub.grandTotalHalala,
      confirmedPaymentsHalala: sub.confirmedPaidHalala,
      pendingPaymentsHalala: sub.recordedDepositHalala,
      paymentDueDate: null,
      paymentNoteAr:
        sub.recordedDepositHalala > 0
          ? "دفعة مقدمة مسجلة من الشاشة 04 بانتظار التحقق المالي."
          : null,
      orderCreatedAt: sub.submittedAt.toISOString(),
      deliveryDate: null,
      deliveredAt: null,
      lastActivityAt: sub.submittedAt.toISOString(),
      lastActivityTitleAr: "إرسال الطلب للمراجعة عبر شاشة المراجعة والإرسال (04)",
      lastActivityActor: sub.salesRepName ?? sub.distributorName ?? "الشاشة 04",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SCREEN_04",
    });
  }

  const roleCfg = ORDERS_ROLE_CONFIG[params.role];
  const activeRepId =
    params.role === "sales_rep" ? (params.repId ?? roleCfg.repId) : null;

  // STRICT SERVER-SIDE ROLE SCOPE ISOLATION BEFORE ANYTHING ELSE!
  const scopedOrders = applyRoleScope(allOrders, params.role, activeRepId);

  // Detect if user tried opening an out-of-scope orderCode via URL!
  let outOfScopeRequestedOrder: string | null = null;
  if (params.requestedOrderCode) {
    const existsAnywhere = allOrders.some(
      (o) => o.orderCode === params.requestedOrderCode
    );
    const existsInScope = scopedOrders.some(
      (o) => o.orderCode === params.requestedOrderCode
    );
    if (existsAnywhere && !existsInScope) {
      outOfScopeRequestedOrder = params.requestedOrderCode;
    }
  }

  // Distinct distributors & sales reps derived strictly from SCOPED orders!
  const distributors = Array.from(
    new Set(
      scopedOrders
        .map((o) => o.distributorName)
        .filter((d): d is string => Boolean(d))
    )
  ).sort((a, b) => a.localeCompare(b, "ar"));

  const repsMap = new Map<string, string>();
  for (const o of scopedOrders) {
    if (o.salesRepId && o.salesRepName) {
      repsMap.set(o.salesRepId, o.salesRepName);
    }
  }
  const salesReps = Array.from(repsMap.entries()).map(([id, nameAr]) => ({
    id,
    nameAr,
  }));

  const savedViews =
    viewRows.length > 0 ? viewRows.map(mapSavedViewRow) : DEFAULT_SAVED_VIEWS;

  return {
    generatedAt: new Date().toISOString(),
    role: params.role,
    activeRepId,
    activeRepName: activeRepId ? roleCfg.actorName : null,
    orders: scopedOrders,
    savedViews,
    distributors,
    salesReps,
    outOfScopeRequestedOrder,
  };
}

export async function importManagedOrderFromJson(params: {
  rawJson: string;
  role: OrdersRoleKey;
  repId?: string | null;
  replaceDuplicate?: boolean;
}): Promise<{
  imported: ManagedOrderDto;
  snapshot: OrdersWorkspaceSnapshot;
  messageAr: string;
}> {
  const existingRows = await prisma.managedOrder.findMany({
    select: { orderCode: true },
  });
  const existingCodes = new Set(existingRows.map((r) => r.orderCode));

  const parsed = parseImportedScreen04OrderJson(params.rawJson, existingCodes);
  if (!parsed.ok) {
    throw new OrdersDomainError(parsed.errorAr, 400);
  }

  if (parsed.isDuplicate && !params.replaceDuplicate) {
    throw new OrdersDomainError(
      `الطلب ${parsed.order.orderCode} موجود بالفعل في القائمة — اختر اسماً مختلفاً أو فعّل خيار التحديث.`,
      409
    );
  }

  const o = parsed.order;
  // If a Sales Rep imports a demo JSON order without an explicit rep, associate it with their scope cleanly
  const effectiveRepId =
    params.role === "sales_rep"
      ? (params.repId ?? ORDERS_ROLE_CONFIG.sales_rep.repId)
      : o.salesRepId;
  const effectiveRepName =
    params.role === "sales_rep"
      ? ORDERS_ROLE_CONFIG.sales_rep.actorName
      : o.salesRepName;

  const data: Prisma.ManagedOrderCreateInput = {
    orderCode: o.orderCode,
    status: o.status,
    priority: o.priority,
    customerName: o.customerName,
    customerMobile: o.customerMobile,
    customerCity: o.customerCity,
    projectName: o.projectName,
    distributorName: o.distributorName,
    salesRepId: effectiveRepId,
    salesRepName: effectiveRepName,
    totalLines: o.totalLines,
    totalDoors: o.totalDoors,
    doorsJson: o.doors as unknown as object,
    subtotalHalala: o.subtotalHalala,
    vatHalala: o.vatHalala,
    totalHalala: o.totalHalala,
    confirmedPaymentsHalala: o.confirmedPaymentsHalala,
    pendingPaymentsHalala: o.pendingPaymentsHalala,
    paymentDueDate: o.paymentDueDate ? new Date(o.paymentDueDate) : null,
    paymentNoteAr: o.paymentNoteAr,
    orderCreatedAt: new Date(o.orderCreatedAt),
    deliveryDate: o.deliveryDate ? new Date(o.deliveryDate) : null,
    deliveredAt: o.deliveredAt ? new Date(o.deliveredAt) : null,
    lastActivityAt: new Date(o.lastActivityAt),
    lastActivityTitleAr: o.lastActivityTitleAr,
    lastActivityActor: o.lastActivityActor,
    hasQualityIssue: o.hasQualityIssue,
    hasRevisionPending: o.hasRevisionPending,
    issueSummaryAr: o.issueSummaryAr,
    source: "IMPORTED_JSON",
  };

  const saved = await prisma.managedOrder.upsert({
    where: { orderCode: o.orderCode },
    update: data,
    create: data,
  });

  const snapshot = await getOrdersWorkspaceSnapshot({
    role: params.role,
    repId: params.repId,
  });

  return {
    imported: mapManagedOrderRow(saved),
    snapshot,
    messageAr: `تم استيراد الطلب ${saved.orderCode} وإضافته إلى القائمة بنجاح.`,
  };
}

export async function createCustomSavedView(input: {
  nameAr: string;
  ownerRole: OrdersRoleKey;
  viewMode: OrdersViewMode;
  filters: Partial<OrdersFilterState>;
  sortBy: OrdersSortField;
  sortDir: "asc" | "desc";
}): Promise<SavedOrderViewDto> {
  const cleanName = input.nameAr.trim();
  if (cleanName.length < 2) {
    throw new OrdersDomainError("يرجى إدخال اسم واضح للعرض المحفوظ (حرفان على الأقل).", 400);
  }
  const viewCode = `CUSTOM_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const created = await prisma.savedOrderView.create({
    data: {
      viewCode,
      nameAr: cleanName,
      ownerRole: input.ownerRole,
      isDefault: false,
      viewMode: input.viewMode,
      filtersJson: input.filters as unknown as object,
      sortBy: input.sortBy,
      sortDir: input.sortDir,
    },
  });
  return mapSavedViewRow(created);
}

export async function renameCustomSavedView(
  id: string,
  nameAr: string
): Promise<SavedOrderViewDto> {
  const existing = await prisma.savedOrderView.findUnique({ where: { id } });
  if (!existing) {
    throw new OrdersDomainError("العرض المحفوظ غير موجود.", 404);
  }
  if (existing.isDefault) {
    throw new OrdersDomainError("لا يمكن تعديل اسم العروض الافتراضية الأساسية.", 400);
  }
  const cleanName = nameAr.trim();
  if (cleanName.length < 2) {
    throw new OrdersDomainError("الاسم الجديد قصير جداً.", 400);
  }
  const updated = await prisma.savedOrderView.update({
    where: { id },
    data: { nameAr: cleanName },
  });
  return mapSavedViewRow(updated);
}

export async function deleteCustomSavedView(id: string): Promise<void> {
  const existing = await prisma.savedOrderView.findUnique({ where: { id } });
  if (!existing) {
    throw new OrdersDomainError("العرض المحفوظ غير موجود.", 404);
  }
  if (existing.isDefault) {
    throw new OrdersDomainError("لا يمكن حذف العروض الافتراضية الأساسية.", 400);
  }
  await prisma.savedOrderView.delete({ where: { id } });
}

export async function restoreDefaultSavedViews(): Promise<SavedOrderViewDto[]> {
  await prisma.savedOrderView.deleteMany({ where: { isDefault: false } });
  for (const v of DEFAULT_SAVED_VIEWS) {
    await prisma.savedOrderView.upsert({
      where: { viewCode: v.viewCode },
      update: {
        nameAr: v.nameAr,
        viewMode: v.viewMode,
        filtersJson: v.filters as unknown as object,
        sortBy: v.sortBy,
        sortDir: v.sortDir,
      },
      create: {
        viewCode: v.viewCode,
        nameAr: v.nameAr,
        ownerRole: v.ownerRole,
        isDefault: true,
        viewMode: v.viewMode,
        filtersJson: v.filters as unknown as object,
        sortBy: v.sortBy,
        sortDir: v.sortDir,
      },
    });
  }
  const rows = await prisma.savedOrderView.findMany({
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  return rows.map(mapSavedViewRow);
}
