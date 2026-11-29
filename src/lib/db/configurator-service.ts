import { prisma } from "@/lib/db/prisma";
import {
  CPQ_SCHEMA_VERSION,
  type CpqCustomer,
  type CpqDraft,
  type CpqOrderLine,
  type CpqPaymentInfo,
  type CpqRoleContext,
  type DoorConfiguration,
  type DoorTemplateRecord,
  type AttachmentMeta,
} from "@/domain/cpq/types";
import { DEFAULT_DOOR_CONFIG } from "@/domain/cpq/config";
import {
  buildPublishedCatalogRuntimeContext,
  type PublishedCatalogRuntimeContext,
} from "@/domain/cpq/published-catalog-bridge";
import {
  buildPublishedRulesRuntimeContext,
  type PublishedRulesRuntimeContext,
} from "@/domain/rules-studio/published-rules-bridge";
import { buildFallbackCatalogRef } from "../../../prisma/seed-rules-studio";
import {
  createBlankPaymentInfo,
  createDraftCode,
  createNewLine,
} from "@/domain/cpq/demo-scenarios";
import { isValidSaudiMobile } from "@/domain/cpq/validator";
import { getPublishedCatalogForConsumers } from "@/lib/db/catalog-studio-service";
import { getPublishedRulesForConsumers } from "@/lib/db/rules-studio-service";
import {
  ALL_COMMERCIAL_SCOPE,
  buildOwnerWhere,
  canAccessOwnedRecord,
  ownerStampForScope,
  type CommercialDataScope,
} from "@/lib/auth/data-scope";

export class ConfiguratorScopeError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 404) {
    super(message);
    this.name = "ConfiguratorScopeError";
    this.statusCode = statusCode;
  }
}

function mapCustomerRow(row: {
  id: string;
  customerCode: string;
  name: string;
  mobile: string;
  city: string;
  address: string;
  segment: string;
  isSeeded: boolean;
}): CpqCustomer {
  const seg =
    row.segment === "distributor" || row.segment === "homeowner"
      ? row.segment
      : "contractor";
  return {
    id: row.id,
    customerCode: row.customerCode,
    name: row.name,
    mobile: row.mobile,
    city: row.city,
    address: row.address,
    segment: seg,
    isSeeded: row.isSeeded,
  };
}

function mapTemplateRow(row: {
  id: string;
  name: string;
  description: string | null;
  configJson: unknown;
  isDefault: boolean;
  createdAt: Date;
}): DoorTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    configuration: row.configJson as DoorConfiguration,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapDraftRow(row: {
  draftCode: string;
  schemaVersion: string;
  roleContext: string;
  customerSnapshotJson: unknown;
  linesJson: unknown;
  attachmentsMetaJson: unknown;
  paymentInfoJson: unknown;
  notes: string | null;
  updatedAt: Date;
}): CpqDraft {
  const role: CpqRoleContext =
    row.roleContext === "sales_rep" || row.roleContext === "distributor"
      ? row.roleContext
      : "coordinator";

  return {
    schemaVersion: row.schemaVersion || CPQ_SCHEMA_VERSION,
    draftId: row.draftCode,
    roleContext: role,
    customer: (row.customerSnapshotJson as CpqCustomer | null) ?? null,
    lines: Array.isArray(row.linesJson) ? (row.linesJson as CpqOrderLine[]) : [],
    attachments: Array.isArray(row.attachmentsMetaJson)
      ? (row.attachmentsMetaJson as AttachmentMeta[])
      : [],
    paymentInfo:
      row.paymentInfoJson && typeof row.paymentInfoJson === "object"
        ? (row.paymentInfoJson as CpqPaymentInfo)
        : createBlankPaymentInfo(),
    notes: row.notes ?? "",
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildTemplateVisibilityWhere(
  scope: CommercialDataScope
): Record<string, unknown> {
  if (scope.kind === "ALL") return { ownerAccountId: null };
  // External accounts see shared factory templates + their own private templates only.
  return { OR: [{ ownerAccountId: null, ownerUserId: null }, buildOwnerWhere(scope)] };
}

function buildCleanFreshDraft(roleContext: CpqRoleContext = "coordinator"): CpqDraft {
  return {
    schemaVersion: CPQ_SCHEMA_VERSION,
    draftId: createDraftCode(),
    roleContext,
    customer: null,
    lines: [
      createNewLine([], {
        lineId: "LN-01",
        quantity: 1,
        locationNote: "",
        configuration: { ...DEFAULT_DOOR_CONFIG },
      }),
    ],
    attachments: [],
    paymentInfo: createBlankPaymentInfo(),
    notes: "",
    updatedAt: new Date().toISOString(),
  };
}

export async function getConfiguratorBootstrap(
  draftCode?: string,
  scope: CommercialDataScope = ALL_COMMERCIAL_SCOPE
) {
  const ownerWhere = buildOwnerWhere(scope);
  const isExternalScope = scope.kind === "ACCOUNT";
  const [
    customersRows,
    templatesRows,
    submittedCodesRows,
    recentDrafts,
    publishedRaw,
    publishedRulesRaw,
  ] = await Promise.all([
    // External accounts never receive the internal customer directory (names, mobiles, addresses).
    isExternalScope
      ? Promise.resolve([])
      : prisma.customerDirectory.findMany({
          orderBy: [{ isSeeded: "desc" }, { createdAt: "desc" }],
        }),
    prisma.doorTemplate.findMany({
      where: buildTemplateVisibilityWhere(scope),
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    }),
    prisma.orderSubmission.findMany({
      where: ownerWhere,
      select: { draftCode: true },
    }),
    prisma.configuratorDraft.findMany({
      where: { status: { not: "SUBMITTED" }, ...ownerWhere },
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: {
        draftCode: true,
        status: true,
        updatedAt: true,
        customerSnapshotJson: true,
        linesJson: true,
      },
    }),
    getPublishedCatalogForConsumers(false).catch(() => null),
    getPublishedRulesForConsumers(false).catch(() => null),
  ]);

  const publishedCatalog: PublishedCatalogRuntimeContext | null = publishedRaw
    ? buildPublishedCatalogRuntimeContext(publishedRaw)
    : null;

  const fallbackRef = buildFallbackCatalogRef();
  const catalogRefLite = publishedRaw
    ? {
        catalogVersion: publishedRaw.catalogVersion,
        models: publishedRaw.models,
        finishes: publishedRaw.finishes,
        locks: publishedRaw.locks,
        framesAndTrims: publishedRaw.framesAndTrims,
        materials: [],
        compatibilityByPair: Object.fromEntries(
          publishedRaw.compatibilityRules.map((c) => [
            `${c.modelCode}::${c.finishCode}`,
            { compatible: c.compatible, blockReasonAr: c.blockReasonAr },
          ])
        ),
        vatRate: publishedRaw.pricingPolicy?.vatRate ?? 0.15,
      }
    : { ...fallbackRef, materials: [] };

  const publishedRules: PublishedRulesRuntimeContext | null = publishedRulesRaw
    ? buildPublishedRulesRuntimeContext(publishedRulesRaw, catalogRefLite)
    : null;

  const submittedDraftCodes = new Set(submittedCodesRows.map((r) => r.draftCode));

  let draftRow = null;
  if (draftCode) {
    const candidate = await prisma.configuratorDraft.findUnique({
      where: { draftCode },
    });
    // Never reopen an already-submitted draft for editing under the same draftCode!
    // Never open a draft owned by another commercial account (P0-1).
    if (
      candidate &&
      canAccessOwnedRecord(scope, candidate) &&
      candidate.status !== "SUBMITTED" &&
      !submittedDraftCodes.has(candidate.draftCode)
    ) {
      draftRow = candidate;
    }
  } else {
    const unsubmitted = await prisma.configuratorDraft.findMany({
      where: { status: { not: "SUBMITTED" }, ...ownerWhere },
      orderBy: { updatedAt: "desc" },
      take: 10,
    });
    draftRow =
      unsubmitted.find((d) => !submittedDraftCodes.has(d.draftCode)) ?? null;
  }

  const activeDraft: CpqDraft = draftRow
    ? {
        ...mapDraftRow(draftRow),
        catalogVersion: publishedCatalog?.catalogVersion ?? null,
        rulesVersion: publishedRules?.rulesVersion ?? null,
      }
    : {
        ...buildCleanFreshDraft(isExternalScope ? "distributor" : "coordinator"),
        catalogVersion: publishedCatalog?.catalogVersion ?? null,
        rulesVersion: publishedRules?.rulesVersion ?? null,
      };

  return {
    publishedCatalog,
    publishedRules,
    customers: customersRows.map(mapCustomerRow),
    templates: templatesRows.map(mapTemplateRow),
    activeDraft,
    recentDrafts: recentDrafts
      .filter((d) => !submittedDraftCodes.has(d.draftCode))
      .map((d) => ({
        draftCode: d.draftCode,
        status: d.status,
        updatedAt: d.updatedAt.toISOString(),
        customerName:
          (d.customerSnapshotJson as { name?: string } | null)?.name ?? "بدون عميل",
        linesCount: Array.isArray(d.linesJson) ? d.linesJson.length : 0,
      })),
  };
}

export async function listCustomers(search?: string): Promise<CpqCustomer[]> {
  const q = search?.trim();
  const rows = await prisma.customerDirectory.findMany({
    where: q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { mobile: { contains: q, mode: "insensitive" } },
            { city: { contains: q, mode: "insensitive" } },
            { customerCode: { contains: q, mode: "insensitive" } },
          ],
        }
      : undefined,
    orderBy: [{ isSeeded: "desc" }, { createdAt: "desc" }],
    take: 50,
  });

  return rows.map(mapCustomerRow);
}

export async function createCustomerRecord(input: {
  name: string;
  mobile: string;
  city: string;
  address: string;
  segment?: string;
}): Promise<CpqCustomer> {
  const name = input.name.trim();
  const mobile = input.mobile.trim();
  const city = input.city.trim();
  const address = input.address.trim();

  if (name.length < 2) {
    throw new Error("اسم العميل مطلوب ويجب أن لا يقل عن حرفين.");
  }
  if (!isValidSaudiMobile(mobile)) {
    throw new Error("صيغة رقم الجوال السعودي غير صحيحة (مثال: 0501234567 أو +966501234567).");
  }
  if (city.length < 2) {
    throw new Error("المدينة مطلوبة.");
  }

  const count = await prisma.customerDirectory.count();
  const customerCode = `CUST-${String(count + 101).padStart(3, "0")}-${Math.floor(10 + Math.random() * 89)}`;

  const created = await prisma.customerDirectory.create({
    data: {
      customerCode,
      name,
      mobile,
      city,
      address: address || city,
      segment:
        input.segment === "distributor" || input.segment === "homeowner"
          ? input.segment
          : "contractor",
      isSeeded: false,
    },
  });

  return mapCustomerRow(created);
}

/**
 * Persists a draft to PostgreSQL even if lines contain blocking validation errors.
 * Only validates structural integrity so autosave never fails on out-of-range measurements.
 */
export async function upsertConfiguratorDraft(
  draft: CpqDraft,
  status: "DRAFT" | "READY_FOR_REVIEW" = "DRAFT",
  scope: CommercialDataScope = ALL_COMMERCIAL_SCOPE
): Promise<{ draft: CpqDraft; savedAt: string }> {
  let draftCode =
    draft.draftId && draft.draftId.trim().length >= 4
      ? draft.draftId.trim()
      : createDraftCode();

  // STRICT IMMUTABILITY GUARD: Never overwrite or reuse a draftCode that was already submitted!
  const [existingSubmission, existingDraft] = await Promise.all([
    prisma.orderSubmission.findFirst({
      where: { draftCode },
      select: { id: true },
    }),
    prisma.configuratorDraft.findUnique({
      where: { draftCode },
      select: { status: true, ownerAccountId: true, ownerUserId: true },
    }),
  ]);
  // P0-1: an external account can NEVER overwrite another account's (or an internal) draft.
  // A foreign draftCode is treated as unknown: the save forks into a brand-new owned draft.
  const foreignDraft = Boolean(existingDraft) && !canAccessOwnedRecord(scope, existingDraft);
  if (existingSubmission || existingDraft?.status === "SUBMITTED" || foreignDraft) {
    draftCode = createDraftCode();
  }
  const owner = ownerStampForScope(scope);
  const roleContext: CpqRoleContext =
    scope.kind === "ACCOUNT" ? "distributor" : draft.roleContext || "coordinator";

  // Strip any accidental raw data URLs if ever passed inside attachments metadata
  const safeAttachments = (draft.attachments ?? []).map((att) => ({
    id: att.id,
    lineId: att.lineId,
    fileName: att.fileName,
    mimeType: att.mimeType,
    sizeBytes: att.sizeBytes,
    note: att.note,
    annotations: att.annotations ?? [],
    persistedLocallyOnly: true,
    addedAt: att.addedAt,
  }));

  const saved = await prisma.configuratorDraft.upsert({
    where: { draftCode },
    update: {
      schemaVersion: draft.schemaVersion || CPQ_SCHEMA_VERSION,
      roleContext,
      customerId: draft.customer?.id ?? null,
      customerSnapshotJson: (draft.customer ?? null) as unknown as object,
      linesJson: (draft.lines ?? []) as unknown as object,
      attachmentsMetaJson: safeAttachments as unknown as object,
      paymentInfoJson: (draft.paymentInfo ?? createBlankPaymentInfo()) as unknown as object,
      notes: draft.notes ?? "",
      status,
    },
    create: {
      draftCode,
      schemaVersion: draft.schemaVersion || CPQ_SCHEMA_VERSION,
      roleContext,
      customerId: draft.customer?.id ?? null,
      customerSnapshotJson: (draft.customer ?? null) as unknown as object,
      linesJson: (draft.lines ?? []) as unknown as object,
      attachmentsMetaJson: safeAttachments as unknown as object,
      paymentInfoJson: (draft.paymentInfo ?? createBlankPaymentInfo()) as unknown as object,
      notes: draft.notes ?? "",
      status,
      ownerAccountId: owner.ownerAccountId,
      ownerUserId: owner.ownerUserId,
    },
  });

  return {
    draft: mapDraftRow(saved),
    savedAt: saved.updatedAt.toISOString(),
  };
}

export async function listTemplates(
  scope: CommercialDataScope = ALL_COMMERCIAL_SCOPE
): Promise<DoorTemplateRecord[]> {
  const rows = await prisma.doorTemplate.findMany({
    where: buildTemplateVisibilityWhere(scope),
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(mapTemplateRow);
}

export async function createTemplateRecord(
  input: {
    name: string;
    description?: string;
    configuration: DoorConfiguration;
  },
  scope: CommercialDataScope = ALL_COMMERCIAL_SCOPE
): Promise<DoorTemplateRecord> {
  const name = input.name.trim();
  if (name.length < 2) {
    throw new Error("اسم القالب مطلوب ويجب ألا يقل عن حرفين.");
  }

  const owner = ownerStampForScope(scope);
  const created = await prisma.doorTemplate.create({
    data: {
      name,
      description: input.description?.trim() || null,
      configJson: input.configuration as unknown as object,
      isDefault: false,
      ownerAccountId: owner.ownerAccountId,
      ownerUserId: owner.ownerUserId,
    },
  });

  return mapTemplateRow(created);
}

/**
 * Templates may only be mutated by their owner: external accounts manage their own
 * private templates; shared factory templates are internal-managed only (P0-1).
 */
async function assertTemplateMutable(
  id: string,
  scope: CommercialDataScope
): Promise<void> {
  const row = await prisma.doorTemplate.findUnique({
    where: { id },
    select: { ownerAccountId: true, ownerUserId: true },
  });
  const isShared = Boolean(row) && !row!.ownerAccountId && !row!.ownerUserId;
  const allowed =
    Boolean(row) &&
    (scope.kind === "ALL" ? isShared : canAccessOwnedRecord(scope, row));
  if (!allowed) {
    throw new ConfiguratorScopeError("القالب المطلوب غير موجود ضمن نطاق حسابك.", 404);
  }
}

export async function renameTemplateRecord(
  id: string,
  name: string,
  scope: CommercialDataScope = ALL_COMMERCIAL_SCOPE
): Promise<DoorTemplateRecord> {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    throw new Error("اسم القالب الجديد غير صالح.");
  }
  await assertTemplateMutable(id, scope);

  const updated = await prisma.doorTemplate.update({
    where: { id },
    data: { name: trimmed },
  });

  return mapTemplateRow(updated);
}

export async function deleteTemplateRecord(
  id: string,
  scope: CommercialDataScope = ALL_COMMERCIAL_SCOPE
): Promise<void> {
  await assertTemplateMutable(id, scope);
  await prisma.doorTemplate.delete({ where: { id } });
}
