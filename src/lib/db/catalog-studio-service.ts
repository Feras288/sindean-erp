import { Prisma } from "@prisma/client";
import { seedCatalogStudioData } from "../../../prisma/seed-catalog-studio";
import { CATALOG_STUDIO_ROLES } from "@/domain/catalog-studio/config";
import {
  computeCatalogDiff,
  createStandardRouting,
  formatSarFromHalala,
  formatSignedSarDeltaFromHalala,
  validateCatalogForPublish,
  validateCatalogImportJson,
} from "@/domain/catalog-studio/engine";
import {
  CATALOG_STUDIO_SCHEMA_VERSION,
  type ApprovedOrderHistoricalSnapshot,
  type CatalogAuditEventDto,
  type CatalogBomRule,
  type CatalogDiffSummary,
  type CatalogFinishItem,
  type CatalogFrameTrimItem,
  type CatalogLockItem,
  type CatalogMaterialMasterItem,
  type CatalogModelItem,
  type CatalogRoutingDefinition,
  type CatalogSnapshotPayload,
  type CatalogStudioRoleKey,
  type CatalogStudioWorkspaceResponse,
  type CatalogVersionRecordDto,
  type LiveInventoryMaterialRef,
} from "@/domain/catalog-studio/types";
import { computeAllMaterialBalances } from "@/domain/inventory/engine";
import { getInventoryWorkspace } from "./inventory-service";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export class CatalogStudioServiceError extends Error {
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
    this.name = "CatalogStudioServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type CatalogStudioActionPayload =
  | {
      action: "UPSERT_MODEL";
      role: CatalogStudioRoleKey;
      model: CatalogModelItem;
      isNew?: boolean;
      cloneFromModelCode?: string;
      reasonAr?: string;
    }
  | {
      action: "UPSERT_FINISH";
      role: CatalogStudioRoleKey;
      finish: CatalogFinishItem;
      isNew?: boolean;
      reasonAr?: string;
    }
  | {
      action: "UPSERT_LOCK";
      role: CatalogStudioRoleKey;
      lock: CatalogLockItem;
      isNew?: boolean;
      reasonAr?: string;
    }
  | {
      action: "UPSERT_FRAME_TRIM";
      role: CatalogStudioRoleKey;
      item: CatalogFrameTrimItem;
      isNew?: boolean;
      reasonAr?: string;
    }
  | {
      action: "UPSERT_MATERIAL";
      role: CatalogStudioRoleKey;
      material: CatalogMaterialMasterItem;
      isNew?: boolean;
      confirmUnitMigration?: boolean;
      reasonAr?: string;
    }
  | {
      action: "UPSERT_BOM_RULE";
      role: CatalogStudioRoleKey;
      rule: CatalogBomRule;
      isNew?: boolean;
      reasonAr?: string;
    }
  | {
      action: "DELETE_DRAFT_BOM_RULE";
      role: CatalogStudioRoleKey;
      ruleId: string;
      reasonAr?: string;
    }
  | {
      action: "UPDATE_MODEL_ROUTING";
      role: CatalogStudioRoleKey;
      routing: CatalogRoutingDefinition;
      reasonAr?: string;
    }
  | {
      action: "UPDATE_COMPATIBILITY_CELL";
      role: CatalogStudioRoleKey;
      modelCode: string;
      finishCode: string;
      compatible: boolean;
      blockReasonAr?: string | null;
      technicalNotesAr?: string | null;
    }
  | {
      action: "TOGGLE_ARCHIVE_ENTITY";
      role: CatalogStudioRoleKey;
      entityType: "MODEL" | "FINISH" | "LOCK" | "FRAME_TRIM" | "MATERIAL";
      entityId: string;
      targetStatus: "ACTIVE" | "ARCHIVED";
      reasonAr?: string;
    }
  | {
      action: "PUBLISH_DRAFT";
      role: CatalogStudioRoleKey;
      idempotencyKey?: string;
      summaryAr: string;
    }
  | {
      action: "CREATE_DRAFT_FROM_VERSION";
      role: CatalogStudioRoleKey;
      sourceVersionCode: string;
      reasonAr?: string;
    }
  | {
      action: "DISCARD_DRAFT_CHANGES";
      role: CatalogStudioRoleKey;
      reasonAr?: string;
    }
  | {
      action: "APPLY_IMPORTED_CATALOG";
      role: CatalogStudioRoleKey;
      rawJsonText: string;
      confirmOverwriteDraft: boolean;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: CatalogStudioRoleKey;
    };

function makeEventId(): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `CAT-AUD-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

function nextVersionCode(currentCode: string): string {
  const m = /^CAT-V(\d+)$/i.exec(currentCode.trim());
  const num = m ? Number(m[1]) : 2;
  return `CAT-V${num + 1}`;
}

function nextDraftCode(publishedVersionCode: string): string {
  return `DRAFT-${nextVersionCode(publishedVersionCode)}`;
}

async function loadLiveInventoryRefMap(): Promise<
  Record<string, LiveInventoryMaterialRef>
> {
  try {
    const invWorkspace = await getInventoryWorkspace("factory_manager");
    const { balances } = computeAllMaterialBalances({
      materials: invWorkspace.materials,
      stockMovements: invWorkspace.stockMovements,
      reservationEvents: invWorkspace.reservationEvents,
    });
    const map: Record<string, LiveInventoryMaterialRef> = {};
    for (const b of balances) {
      map[b.material.materialId] = {
        materialId: b.material.materialId,
        code: b.material.code,
        unit: b.material.unit,
        onHand: b.onHand,
        reserved: b.reserved,
        available: b.available,
        incomingQty: b.material.incomingQty,
        isDecorativeFilm: b.material.isDecorativeFilm,
        finishCode: b.material.finishCode,
        inventoryThreshold: b.material.customerAvailabilityThreshold,
        stockStatus: b.stockStatus,
        lastMovementAt: b.lastMovementAt,
      };
    }
    return map;
  } catch (err) {
    console.warn("[catalog-studio] Unable to fetch live inventory balances:", err);
    return {};
  }
}

function sanitizeSnapshotForRole(
  snapshot: CatalogSnapshotPayload,
  role: CatalogStudioRoleKey
): CatalogSnapshotPayload {
  const perms = CATALOG_STUDIO_ROLES[role];
  if (perms.canViewBomAndRouting) {
    return snapshot;
  }
  // Coordinator / Distributor / Customer: strip internal BOM rules & shop-floor routings on SERVER!
  return {
    ...snapshot,
    models: perms.canViewInternalStudio
      ? snapshot.models
      : snapshot.models.filter((m) => m.status === "ACTIVE"),
    finishes: perms.canViewInternalStudio
      ? snapshot.finishes
      : snapshot.finishes.filter((f) => f.status === "ACTIVE"),
    locks: perms.canViewInternalStudio
      ? snapshot.locks
      : snapshot.locks.filter((l) => l.status === "ACTIVE"),
    framesAndTrims: perms.canViewInternalStudio
      ? snapshot.framesAndTrims
      : snapshot.framesAndTrims.filter((ft) => ft.status === "ACTIVE"),
    materials: [],
    bomRules: [],
    routingDefinitions: [],
  };
}

export async function getCatalogStudioWorkspace(
  role: CatalogStudioRoleKey = "factory_manager"
): Promise<CatalogStudioWorkspaceResponse> {
  if (!isAutoSeedDisabled()) {
    await seedCatalogStudioData(prisma, false);
  }

  const [state, versionsRows, auditRows, liveInventoryByMaterialId] =
    await Promise.all([
      prisma.catalogStudioState.findUniqueOrThrow({ where: { id: "singleton" } }),
      prisma.catalogStudioVersion.findMany({
        orderBy: { publishedAt: "desc" },
        take: 30,
      }),
      prisma.catalogStudioAuditEvent.findMany({
        orderBy: { occurredAt: "desc" },
        take: 150,
      }),
      loadLiveInventoryRefMap(),
    ]);

  const perms = CATALOG_STUDIO_ROLES[role] ?? CATALOG_STUDIO_ROLES.factory_manager;
  const rawPublished = state.publishedSnapshotJson as unknown as CatalogSnapshotPayload;
  const rawDraft = state.draftSnapshotJson as unknown as CatalogSnapshotPayload;
  const approvedOrders =
    state.approvedOrderSnapshotsJson as unknown as ApprovedOrderHistoricalSnapshot[];

  const restrictedExternalRole = !perms.canViewInternalStudio;

  // External roles (distributor / customer) NEVER see unpublished drafts, internal BOM, routing, stock quantities, or audit logs!
  const publishedSnapshot = sanitizeSnapshotForRole(rawPublished, role);
  const draftSnapshot = perms.canViewInternalStudio
    ? sanitizeSnapshotForRole(rawDraft, role)
    : publishedSnapshot;

  // Strip live warehouse On-Hand/Reserved quantities for external roles (only expose sanitized availability flags via /published)
  const safeInventoryMap: Record<string, LiveInventoryMaterialRef> =
    restrictedExternalRole ? {} : liveInventoryByMaterialId;

  const versions: CatalogVersionRecordDto[] = perms.canViewAuditAndVersions
    ? versionsRows.map((v) => ({
        versionCode: v.versionCode,
        previousVersionCode: v.previousVersionCode,
        status: v.status === "SUPERSEDED" ? "SUPERSEDED" : "PUBLISHED",
        summaryAr: v.summaryAr,
        changedItemsCount: v.changedItemsCount,
        diffSummary: v.diffSummaryJson as unknown as CatalogDiffSummary,
        snapshot: v.snapshotJson as unknown as CatalogSnapshotPayload,
        publishedBy: v.publishedBy,
        publishedByRole: v.publishedByRole,
        publishedAt: v.publishedAt.toISOString(),
        source:
          v.source === "LIVE" || v.source === "IMPORTED_JSON"
            ? v.source
            : "SEEDED",
      }))
    : [];

  const auditEvents: CatalogAuditEventDto[] = perms.canViewAuditAndVersions
    ? auditRows.map((a) => ({
        eventId: a.eventId,
        entityType: a.entityType as CatalogAuditEventDto["entityType"],
        entityId: a.entityId,
        entityCode: a.entityCode,
        changeType: a.changeType,
        oldValueAr: a.oldValueAr,
        newValueAr: a.newValueAr,
        reasonAr: a.reasonAr,
        versionOrDraftRef: a.versionOrDraftRef,
        actorId: a.actorId,
        actorName: a.actorName,
        actorRole: a.actorRole,
        details: (a.detailsJson as Record<string, unknown> | null) ?? null,
        source:
          a.source === "LIVE" || a.source === "IMPORTED_JSON"
            ? a.source
            : "SEEDED",
        occurredAt: a.occurredAt.toISOString(),
      }))
    : [];

  return {
    schemaVersion: CATALOG_STUDIO_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    role,
    restrictedExternalRole,
    currentPublishedVersion: state.currentPublishedVersion,
    activeDraftCode: state.activeDraftCode,
    draftUpdatedAt: state.draftUpdatedAt.toISOString(),
    draftUpdatedBy: state.draftUpdatedBy,
    publishedSnapshot,
    draftSnapshot,
    liveInventoryByMaterialId: safeInventoryMap,
    approvedOrderSnapshots: restrictedExternalRole ? [] : approvedOrders,
    versions,
    auditEvents,
  };
}

/**
 * Public/Cross-screen published catalog consumer endpoint for Screen 03 (/configurator),
 * Screen 07 (/approval), and Screen 08 (/revisions).
 * Strictly returns ONLY the active PUBLISHED snapshot — never unpublished draft changes!
 */
export async function getPublishedCatalogForConsumers(includeInternalBom = false) {
  if (!isAutoSeedDisabled()) {
    await seedCatalogStudioData(prisma, false);
  }
  const [state, liveInventoryByMaterialId] = await Promise.all([
    prisma.catalogStudioState.findUniqueOrThrow({ where: { id: "singleton" } }),
    loadLiveInventoryRefMap(),
  ]);
  const published = state.publishedSnapshotJson as unknown as CatalogSnapshotPayload;

  return {
    schemaVersion: CATALOG_STUDIO_SCHEMA_VERSION,
    catalogVersion: state.currentPublishedVersion,
    generatedAt: new Date().toISOString(),
    models: published.models.filter((m) => m.status === "ACTIVE"),
    finishes: published.finishes
      .filter((f) => f.status === "ACTIVE")
      .map((f) => {
        const inv = liveInventoryByMaterialId[f.linkedMaterialId];
        const availableForNewOrders = inv
          ? inv.available >= f.customerAvailabilityThreshold &&
            f.visibilityPolicy !== "ALWAYS_HIDDEN"
          : false;
        return {
          ...f,
          availableForNewOrders,
        };
      }),
    locks: published.locks.filter((l) => l.status === "ACTIVE"),
    framesAndTrims: published.framesAndTrims.filter((ft) => ft.status === "ACTIVE"),
    compatibilityRules: published.compatibilityRules,
    pricingPolicy: published.pricingPolicy,
    ...(includeInternalBom
      ? {
          materials: published.materials,
          bomRules: published.bomRules,
          routingDefinitions: published.routingDefinitions,
        }
      : {}),
  };
}

function assertFactoryManagerEdit(role: CatalogStudioRoleKey, actionLabelAr: string) {
  const perms = CATALOG_STUDIO_ROLES[role];
  if (!perms || !perms.canEditDraft) {
    throw new CatalogStudioServiceError(
      `غير مصرح لدور «${perms?.titleAr ?? role}» بتنفيذ إجراء «${actionLabelAr}». هذه الصلاحية محصورة بمدير المصنع.`,
      403,
      "FORBIDDEN_ROLE"
    );
  }
}

export async function executeCatalogStudioAction(
  payload: CatalogStudioActionPayload
): Promise<{
  ok: true;
  messageAr: string;
  publishedVersionCode?: string;
  workspace: CatalogStudioWorkspaceResponse;
}> {
  if (!isAutoSeedDisabled()) {
    await seedCatalogStudioData(prisma, false);
  }
  const role = payload.role;
  const roleMeta = CATALOG_STUDIO_ROLES[role];
  if (!roleMeta) {
    throw new CatalogStudioServiceError("دور المستخدم غير معروف.", 400, "INVALID_ROLE");
  }

  const now = new Date();
  const nowIso = now.toISOString();

  if (payload.action === "RESET_DEMO_DATA") {
    assertFactoryManagerEdit(role, "إعادة ضبط بيانات الكتالوج التجريبية");
    await seedCatalogStudioData(prisma, true);
    const workspace = await getCatalogStudioWorkspace(role);
    return {
      ok: true,
      messageAr: "تمت إعادة ضبط بيانات استوديو الكتالوج إلى الوضع المرجعي بنجاح.",
      workspace,
    };
  }

  const state = await prisma.catalogStudioState.findUniqueOrThrow({
    where: { id: "singleton" },
  });
  const published = state.publishedSnapshotJson as unknown as CatalogSnapshotPayload;
  const draft: CatalogSnapshotPayload = structuredClone(
    state.draftSnapshotJson as unknown as CatalogSnapshotPayload
  );

  const persistDraftAndAudit = async (
    updatedDraft: CatalogSnapshotPayload,
    audit: {
      entityType: CatalogAuditEventDto["entityType"];
      entityId: string;
      entityCode: string;
      changeType: string;
      oldValueAr: string | null;
      newValueAr: string | null;
      reasonAr?: string | null;
      details?: Record<string, unknown> | null;
    }
  ) => {
    await prisma.$transaction(async (tx) => {
      await tx.catalogStudioState.update({
        where: { id: "singleton" },
        data: {
          draftSnapshotJson: updatedDraft as unknown as Prisma.InputJsonValue,
          draftUpdatedAt: now,
          draftUpdatedBy: roleMeta.actorName,
        },
      });
      await tx.catalogStudioAuditEvent.create({
        data: {
          eventId: makeEventId(),
          entityType: audit.entityType,
          entityId: audit.entityId,
          entityCode: audit.entityCode,
          changeType: audit.changeType,
          oldValueAr: audit.oldValueAr,
          newValueAr: audit.newValueAr,
          reasonAr: audit.reasonAr ?? null,
          versionOrDraftRef: state.activeDraftCode,
          actorId: roleMeta.actorId,
          actorName: roleMeta.actorName,
          actorRole: role,
          detailsJson: audit.details
            ? (audit.details as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          source: "LIVE",
          occurredAt: now,
        },
      });
    });
  };

  switch (payload.action) {
    case "UPSERT_MODEL": {
      assertFactoryManagerEdit(role, "تحرير أو إضافة موديل باب");
      const m = payload.model;
      const codeUpper = m.code.trim().toUpperCase();
      if (!codeUpper || !m.nameAr.trim()) {
        throw new CatalogStudioServiceError("اسم الموديل ورمزه حقول إلزامية.", 400);
      }
      if (!Number.isFinite(m.basePriceHalala) || m.basePriceHalala < 0) {
        throw new CatalogStudioServiceError("لا يُقبل سعر أساسي سالب للموديل.", 400);
      }

      const existingIdx = draft.models.findIndex((item) => item.id === m.id);
      const duplicateCode = draft.models.find(
        (item) => item.code.toUpperCase() === codeUpper && item.id !== m.id
      );
      if (duplicateCode) {
        throw new CatalogStudioServiceError(
          `رمز الموديل «${codeUpper}» مستخدم مسبقاً (بما في ذلك الموديلات المؤرشفة) ولا يجوز تكراره.`,
          409,
          "DUPLICATE_MODEL_CODE"
        );
      }

      const publishedArchivedReuse =
        existingIdx < 0 &&
        published.models.some(
          (pm) => pm.status === "ARCHIVED" && pm.code.toUpperCase() === codeUpper
        );
      if (publishedArchivedReuse) {
        throw new CatalogStudioServiceError(
          `لا يسمح بإعادة استخدام رمز موديل مؤرشف (${codeUpper}) لموديل جديد مختلف.`,
          409,
          "ARCHIVED_CODE_REUSE"
        );
      }

      const cleanModel: CatalogModelItem = {
        ...m,
        code: codeUpper,
        nameAr: m.nameAr.trim(),
        nameEn: (m.nameEn ?? "").trim() || codeUpper,
        updatedAt: nowIso,
        updatedBy: roleMeta.actorName,
      };

      const prevModel = existingIdx >= 0 ? draft.models[existingIdx] : null;
      if (existingIdx >= 0) {
        draft.models[existingIdx] = cleanModel;
      } else {
        draft.models.push(cleanModel);
        // Ensure new model gets a canonical 5-station routing & default compatibility cells
        const sourceRouting = payload.cloneFromModelCode
          ? draft.routingDefinitions.find(
              (rt) => rt.modelCode === payload.cloneFromModelCode
            )
          : null;
        draft.routingDefinitions.push(
          sourceRouting
            ? {
                ...structuredClone(sourceRouting),
                modelCode: codeUpper,
                routingVersion: "RT-V1",
                updatedAt: nowIso,
                updatedBy: roleMeta.actorName,
              }
            : createStandardRouting(codeUpper, roleMeta.actorName, nowIso)
        );
        for (const fin of draft.finishes) {
          if (
            !draft.compatibilityRules.some(
              (c) => c.modelCode === codeUpper && c.finishCode === fin.code
            )
          ) {
            draft.compatibilityRules.push({
              id: `${codeUpper}::${fin.code}`,
              modelCode: codeUpper,
              finishCode: fin.code,
              compatible: true,
              blockReasonAr: null,
              technicalNotesAr: "توافق افتراضي مبدئي لموديل جديد داخل المسودة.",
              updatedAt: nowIso,
              updatedBy: roleMeta.actorName,
            });
          }
        }
      }

      const changeType = !prevModel
        ? "CREATED"
        : prevModel.basePriceHalala !== cleanModel.basePriceHalala
          ? "UPDATED_PRICE"
          : prevModel.customImageName !== cleanModel.customImageName
            ? "UPDATED_IMAGE"
            : "UPDATED_DETAILS";

      await persistDraftAndAudit(draft, {
        entityType: "MODEL",
        entityId: cleanModel.id,
        entityCode: cleanModel.code,
        changeType,
        oldValueAr: prevModel
          ? `${prevModel.nameAr} — ${formatSarFromHalala(prevModel.basePriceHalala)}`
          : null,
        newValueAr: `${cleanModel.nameAr} — ${formatSarFromHalala(cleanModel.basePriceHalala)}`,
        reasonAr: payload.reasonAr ?? (prevModel ? "تحديث تعريف الموديل في المسودة" : "إنشاء موديل جديد في المسودة"),
      });

      return {
        ok: true,
        messageAr: prevModel
          ? `تم حفظ تعديل الموديل «${cleanModel.nameAr} (${cleanModel.code})» في المسودة (${state.activeDraftCode}) دون تغيير الإصدار المنشور.`
          : `تمت إضافة الموديل الجديد «${cleanModel.nameAr} (${cleanModel.code})» في المسودة.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "UPSERT_FINISH": {
      assertFactoryManagerEdit(role, "تحرير أو إضافة لون تشطيب");
      const f = payload.finish;
      const codeLower = f.code.trim().toLowerCase();
      if (!codeLower || !f.nameAr.trim() || !f.sku.trim()) {
        throw new CatalogStudioServiceError("اسم اللون ورمزه ورمز SKU حقول مطلوبة.", 400);
      }
      const linkedMat = draft.materials.find((m) => m.id === f.linkedMaterialId);
      if (!linkedMat) {
        throw new CatalogStudioServiceError(
          `يجب ربط اللون بمعرّف مادة صحيح من كتالوج المواد (${f.linkedMaterialId}).`,
          400
        );
      }
      if (!Number.isFinite(f.customerAvailabilityThreshold) || f.customerAvailabilityThreshold < 0) {
        throw new CatalogStudioServiceError("حد إتاحة اللون يجب أن يكون رقماً غير سالب.", 400);
      }

      const dup = draft.finishes.find(
        (item) => item.code.toLowerCase() === codeLower && item.id !== f.id
      );
      if (dup) {
        throw new CatalogStudioServiceError(`رمز اللون «${codeLower}» مكرر.`, 409);
      }

      const existingIdx = draft.finishes.findIndex((item) => item.id === f.id);
      const prev = existingIdx >= 0 ? draft.finishes[existingIdx] : null;
      const cleanFinish: CatalogFinishItem = {
        ...f,
        code: codeLower,
        nameAr: f.nameAr.trim(),
        sku: f.sku.trim().toUpperCase(),
        updatedAt: nowIso,
        updatedBy: roleMeta.actorName,
      };

      if (existingIdx >= 0) {
        draft.finishes[existingIdx] = cleanFinish;
      } else {
        draft.finishes.push(cleanFinish);
        for (const m of draft.models) {
          draft.compatibilityRules.push({
            id: `${m.code}::${codeLower}`,
            modelCode: m.code,
            finishCode: codeLower,
            compatible: true,
            blockReasonAr: null,
            technicalNotesAr: "توافق مبدئي للون جديد داخل المسودة.",
            updatedAt: nowIso,
            updatedBy: roleMeta.actorName,
          });
        }
      }

      const thresholdChanged =
        prev && prev.customerAvailabilityThreshold !== cleanFinish.customerAvailabilityThreshold;
      const priceChanged = prev && prev.priceDeltaHalala !== cleanFinish.priceDeltaHalala;

      await persistDraftAndAudit(draft, {
        entityType: "FINISH",
        entityId: cleanFinish.id,
        entityCode: cleanFinish.sku,
        changeType: !prev
          ? "CREATED"
          : thresholdChanged
            ? "THRESHOLD_UPDATED"
            : priceChanged
              ? "UPDATED_PRICE"
              : "UPDATED_DETAILS",
        oldValueAr: prev
          ? `${prev.nameAr} | ${formatSignedSarDeltaFromHalala(prev.priceDeltaHalala)} | حد الإتاحة ${prev.customerAvailabilityThreshold} م²`
          : null,
        newValueAr: `${cleanFinish.nameAr} | ${formatSignedSarDeltaFromHalala(cleanFinish.priceDeltaHalala)} | حد الإتاحة ${cleanFinish.customerAvailabilityThreshold} م²`,
        reasonAr:
          payload.reasonAr ??
          (thresholdChanged
            ? "تحديث حد إتاحة اللون في المسودة دون تعديل الرصيد الفعلي في المخزون"
            : "تعديل خصائص لون التشطيب في المسودة"),
      });

      return {
        ok: true,
        messageAr: `تم حفظ تعديل اللون «${cleanFinish.nameAr}» في المسودة (دون تعديل الرصيد الفعلي بالمخزون).`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "UPSERT_LOCK": {
      assertFactoryManagerEdit(role, "تحرير أو إضافة نوع قفل");
      const l = payload.lock;
      const codeUpper = l.code.trim().toUpperCase();
      if (!codeUpper || !l.nameAr.trim()) {
        throw new CatalogStudioServiceError("رمز القفل واسمه مطلوبان.", 400);
      }
      if (!draft.materials.some((m) => m.id === l.linkedMaterialId)) {
        throw new CatalogStudioServiceError("يجب ربط القفل بمادة صحيحة من كتالوج المواد.", 400);
      }
      const dup = draft.locks.find(
        (item) => item.code.toUpperCase() === codeUpper && item.id !== l.id
      );
      if (dup) {
        throw new CatalogStudioServiceError(`رمز القفل «${codeUpper}» مستخدم مسبقاً.`, 409);
      }
      const idx = draft.locks.findIndex((item) => item.id === l.id);
      const prev = idx >= 0 ? draft.locks[idx] : null;
      const cleanLock: CatalogLockItem = {
        ...l,
        code: codeUpper,
        nameAr: l.nameAr.trim(),
        updatedAt: nowIso,
        updatedBy: roleMeta.actorName,
      };
      if (idx >= 0) draft.locks[idx] = cleanLock;
      else draft.locks.push(cleanLock);

      await persistDraftAndAudit(draft, {
        entityType: "LOCK",
        entityId: cleanLock.id,
        entityCode: cleanLock.code,
        changeType: !prev
          ? "CREATED"
          : prev.priceDeltaHalala !== cleanLock.priceDeltaHalala
            ? "UPDATED_PRICE"
            : "UPDATED_DETAILS",
        oldValueAr: prev
          ? `${prev.nameAr} (${formatSignedSarDeltaFromHalala(prev.priceDeltaHalala)})`
          : null,
        newValueAr: `${cleanLock.nameAr} (${formatSignedSarDeltaFromHalala(cleanLock.priceDeltaHalala)})`,
        reasonAr: payload.reasonAr ?? "تحديث تعريف خيار القفل في المسودة",
      });

      return {
        ok: true,
        messageAr: `تم حفظ تعريف القفل «${cleanLock.nameAr}» في المسودة.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "UPSERT_FRAME_TRIM": {
      assertFactoryManagerEdit(role, "تحرير أو إضافة حلق أو برواز");
      const ft = payload.item;
      const codeUpper = ft.code.trim().toUpperCase();
      if (!codeUpper || !ft.nameAr.trim()) {
        throw new CatalogStudioServiceError("الرمز والاسم العربي مطلوبان.", 400);
      }
      if (
        !Number.isFinite(ft.minWallThicknessMm) ||
        !Number.isFinite(ft.maxWallThicknessMm) ||
        ft.minWallThicknessMm < 0 ||
        ft.maxWallThicknessMm < ft.minWallThicknessMm ||
        ft.maxWallThicknessMm > 300
      ) {
        throw new CatalogStudioServiceError("نطاق سماكة الجدار غير منطقي.", 400);
      }
      if (
        ft.linkedMaterialId &&
        !draft.materials.some((m) => m.id === ft.linkedMaterialId)
      ) {
        throw new CatalogStudioServiceError("المادة المرتبطة بالحلق/البرواز غير موجودة.", 400);
      }
      const dup = draft.framesAndTrims.find(
        (item) => item.code.toUpperCase() === codeUpper && item.id !== ft.id
      );
      if (dup) {
        throw new CatalogStudioServiceError(`الرمز «${codeUpper}» مستخدم مسبقاً.`, 409);
      }
      const idx = draft.framesAndTrims.findIndex((item) => item.id === ft.id);
      const prev = idx >= 0 ? draft.framesAndTrims[idx] : null;
      const cleanFt: CatalogFrameTrimItem = {
        ...ft,
        code: codeUpper,
        nameAr: ft.nameAr.trim(),
        updatedAt: nowIso,
        updatedBy: roleMeta.actorName,
      };
      if (idx >= 0) draft.framesAndTrims[idx] = cleanFt;
      else draft.framesAndTrims.push(cleanFt);

      await persistDraftAndAudit(draft, {
        entityType: "FRAME_TRIM",
        entityId: cleanFt.id,
        entityCode: cleanFt.code,
        changeType: !prev ? "CREATED" : "UPDATED_DETAILS",
        oldValueAr: prev
          ? `${prev.nameAr} (${prev.minWallThicknessMm}–${prev.maxWallThicknessMm} مم | ${formatSignedSarDeltaFromHalala(prev.priceDeltaHalala)})`
          : null,
        newValueAr: `${cleanFt.nameAr} (${cleanFt.minWallThicknessMm}–${cleanFt.maxWallThicknessMm} مم | ${formatSignedSarDeltaFromHalala(cleanFt.priceDeltaHalala)})`,
        reasonAr: payload.reasonAr ?? "تحديث تعريف الحلق/البرواز في المسودة",
      });

      return {
        ok: true,
        messageAr: `تم حفظ المكون «${cleanFt.nameAr}» في المسودة.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "UPSERT_MATERIAL": {
      assertFactoryManagerEdit(role, "تحرير أو إضافة تعريف مادة");
      const mat = payload.material;
      const codeUpper = mat.code.trim().toUpperCase();
      if (!codeUpper || !mat.nameAr.trim() || !mat.unit.trim()) {
        throw new CatalogStudioServiceError("رمز المادة واسمها ووحدة القياس مطلوبة.", 400);
      }
      if (!Number.isFinite(mat.defaultWasteRate) || mat.defaultWasteRate < 0 || mat.defaultWasteRate > 0.5) {
        throw new CatalogStudioServiceError("نسبة الهالك الافتراضية يجب أن تقع بين 0% و 50%.", 400);
      }
      const dup = draft.materials.find(
        (item) => item.code.toUpperCase() === codeUpper && item.id !== mat.id
      );
      if (dup) {
        throw new CatalogStudioServiceError(`رمز المادة «${codeUpper}» مكرر.`, 409);
      }

      const idx = draft.materials.findIndex((item) => item.id === mat.id);
      const prev = idx >= 0 ? draft.materials[idx] : null;

      // Guard against silently changing unit of measurement for historically-used materials!
      if (prev && prev.historicallyUsedInOrders && prev.unit !== mat.unit && !payload.confirmUnitMigration) {
        throw new CatalogStudioServiceError(
          `لا يجوز تغيير وحدة قياس المادة «${prev.nameAr}» المستخدمة في طلبات تاريخية (${prev.unit} ← ${mat.unit}) دون تأكيد إجراء ترحيل موثق أو إنشاء صنف جديد.`,
          409,
          "HISTORICAL_UNIT_CHANGE_BLOCKED"
        );
      }

      const cleanMat: CatalogMaterialMasterItem = {
        ...mat,
        code: codeUpper,
        nameAr: mat.nameAr.trim(),
        updatedAt: nowIso,
        updatedBy: roleMeta.actorName,
      };
      if (idx >= 0) draft.materials[idx] = cleanMat;
      else draft.materials.push(cleanMat);

      await persistDraftAndAudit(draft, {
        entityType: "MATERIAL",
        entityId: cleanMat.id,
        entityCode: cleanMat.code,
        changeType: !prev ? "CREATED" : "UPDATED_DETAILS",
        oldValueAr: prev
          ? `${prev.nameAr} (${prev.unit} | هالك ${Math.round(prev.defaultWasteRate * 100)}%)`
          : null,
        newValueAr: `${cleanMat.nameAr} (${cleanMat.unit} | هالك ${Math.round(cleanMat.defaultWasteRate * 100)}%)`,
        reasonAr: payload.reasonAr ?? "تحديث البيانات المرجعية للمادة (دون المساس برصيد المخزون)",
      });

      return {
        ok: true,
        messageAr: `تم حفظ تعريف المادة «${cleanMat.nameAr}» في المسودة.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "UPSERT_BOM_RULE": {
      assertFactoryManagerEdit(role, "إضافة أو تعديل قاعدة BOM");
      const r = payload.rule;
      if (!r.code.trim() || !r.nameAr.trim()) {
        throw new CatalogStudioServiceError("رمز قاعدة BOM واسمها مطلوبان.", 400);
      }
      if (!draft.materials.some((m) => m.id === r.materialId)) {
        throw new CatalogStudioServiceError(
          `لا يمكن ربط القاعدة بمادة غير موجودة (${r.materialId}).`,
          400
        );
      }
      if (!Number.isFinite(r.wasteRate) || r.wasteRate < 0 || r.wasteRate > 0.5) {
        throw new CatalogStudioServiceError("نسبة الهالك يجب أن تكون بين 0% و 50%.", 400);
      }
      // Note: We allow saving an invalid formula in draft IF the user wants to test Scenario 7/8 error blocking on publish,
      // OR we validate and still flag blocking errors clearly! Wait: let's check Scenario 7 & 8:
      // Scenario 7: "أدخل معادلة تتضمن متغيراً غير معروف → يظهر خطأ واضح → يمنع نشر القاعدة"
      // Scenario 8: "أدخل نص JavaScript بدلاً من معادلة حسابية → لا ينفذ الكود → تظهر رسالة صيغة غير مدعومة"
      // Allowing draft save with explicit warning/blocking flag in Publish Gate lets both live feedback AND publish blocking work cleanly!
      const idx = draft.bomRules.findIndex((item) => item.id === r.id);
      const prev = idx >= 0 ? draft.bomRules[idx] : null;
      const cleanRule: CatalogBomRule = {
        ...r,
        code: r.code.trim().toUpperCase(),
        nameAr: r.nameAr.trim(),
        formula: r.formula.trim(),
        updatedAt: nowIso,
        updatedBy: roleMeta.actorName,
      };
      if (idx >= 0) draft.bomRules[idx] = cleanRule;
      else draft.bomRules.push(cleanRule);

      await persistDraftAndAudit(draft, {
        entityType: "BOM_RULE",
        entityId: cleanRule.id,
        entityCode: cleanRule.code,
        changeType: !prev ? "BOM_ADDED" : "BOM_UPDATED",
        oldValueAr: prev
          ? `${prev.formula} | هالك ${Math.round(prev.wasteRate * 100)}%`
          : null,
        newValueAr: `${cleanRule.formula} | هالك ${Math.round(cleanRule.wasteRate * 100)}%`,
        reasonAr: payload.reasonAr ?? "تحديث قاعدة قائمة المواد BOM في المسودة",
      });

      return {
        ok: true,
        messageAr: `تم حفظ قاعدة BOM «${cleanRule.nameAr} (${cleanRule.code})» في المسودة.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "DELETE_DRAFT_BOM_RULE": {
      assertFactoryManagerEdit(role, "إزالة قاعدة BOM من المسودة");
      const existing = draft.bomRules.find((r) => r.id === payload.ruleId);
      if (!existing) {
        throw new CatalogStudioServiceError("قاعدة BOM غير موجودة.", 404);
      }
      draft.bomRules = draft.bomRules.filter((r) => r.id !== payload.ruleId);

      await persistDraftAndAudit(draft, {
        entityType: "BOM_RULE",
        entityId: existing.id,
        entityCode: existing.code,
        changeType: "BOM_REMOVED",
        oldValueAr: `${existing.nameAr} (${existing.formula})`,
        newValueAr: "أُزيلت من المسودة",
        reasonAr: payload.reasonAr ?? "إزالة قاعدة BOM من المسودة",
      });

      return {
        ok: true,
        messageAr: `تمت إزالة القاعدة «${existing.code}» من المسودة.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "UPDATE_MODEL_ROUTING": {
      assertFactoryManagerEdit(role, "تعديل مسار تصنيع الموديل");
      const rt = payload.routing;
      const cleanRouting: CatalogRoutingDefinition = {
        ...rt,
        independentQcRequired: true, // NEVER removable!
        updatedAt: nowIso,
        updatedBy: roleMeta.actorName,
      };
      const idx = draft.routingDefinitions.findIndex(
        (item) => item.modelCode === rt.modelCode
      );
      const prev = idx >= 0 ? draft.routingDefinitions[idx] : null;
      if (idx >= 0) draft.routingDefinitions[idx] = cleanRouting;
      else draft.routingDefinitions.push(cleanRouting);

      const fmt = (def: CatalogRoutingDefinition) =>
        [...def.stations]
          .sort((a, b) => a.order - b.order)
          .map((s) => s.stationCode)
          .join(" -> ");

      await persistDraftAndAudit(draft, {
        entityType: "ROUTING",
        entityId: cleanRouting.modelCode,
        entityCode: cleanRouting.modelCode,
        changeType: "ROUTING_UPDATED",
        oldValueAr: prev ? fmt(prev) : null,
        newValueAr: fmt(cleanRouting),
        reasonAr: payload.reasonAr ?? "تعديل مسار تصنيع الموديل في المسودة",
      });

      return {
        ok: true,
        messageAr: `تم تحديث مسودة مسار تصنيع الموديل (${cleanRouting.modelCode}) — لن يؤثر على الأبواب قيد الإنتاج أو المنشورة قبل النشر.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "UPDATE_COMPATIBILITY_CELL": {
      assertFactoryManagerEdit(role, "تعديل خلية مصفوفة التوافق");
      const { modelCode, finishCode, compatible, blockReasonAr, technicalNotesAr } = payload;
      const modelExists = draft.models.some((m) => m.code === modelCode);
      const finishExists = draft.finishes.some((f) => f.code === finishCode);
      if (!modelExists || !finishExists) {
        throw new CatalogStudioServiceError("الموديل أو اللون غير موجود في الكتالوج.", 404);
      }

      const id = `${modelCode}::${finishCode}`;
      const publishedRule = published.compatibilityRules.find((c) => c.id === id);
      const publishedChanged = publishedRule && publishedRule.compatible !== compatible;
      if (!compatible && publishedChanged && (!blockReasonAr || blockReasonAr.trim().length < 3)) {
        throw new CatalogStudioServiceError(
          "يتطلب تعطيل توافق منشور إدخال سبب فني واضح موثق في سجل التدقيق.",
          400,
          "REASON_REQUIRED"
        );
      }

      const idx = draft.compatibilityRules.findIndex((c) => c.id === id);
      const prev = idx >= 0 ? draft.compatibilityRules[idx] : null;
      const updatedRule = {
        id,
        modelCode,
        finishCode,
        compatible,
        blockReasonAr: compatible ? null : (blockReasonAr?.trim() || "غير متوافق فنياً وفق المسودة"),
        technicalNotesAr: technicalNotesAr?.trim() || prev?.technicalNotesAr || null,
        updatedAt: nowIso,
        updatedBy: roleMeta.actorName,
      };
      if (idx >= 0) draft.compatibilityRules[idx] = updatedRule;
      else draft.compatibilityRules.push(updatedRule);

      await persistDraftAndAudit(draft, {
        entityType: "COMPATIBILITY",
        entityId: id,
        entityCode: id,
        changeType: "COMPATIBILITY_UPDATED",
        oldValueAr: prev ? (prev.compatible ? "متوافق" : "غير متوافق") : "متوافق",
        newValueAr: compatible ? "متوافق" : `غير متوافق (${updatedRule.blockReasonAr})`,
        reasonAr: updatedRule.blockReasonAr ?? "تفعيل التوافق الفني في المسودة",
      });

      return {
        ok: true,
        messageAr: `تم تحديث توافق (${modelCode} × ${finishCode}) في المسودة فقط — لم يُنشر تلقائياً.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "TOGGLE_ARCHIVE_ENTITY": {
      assertFactoryManagerEdit(role, "أرشفة أو إعادة تنشيط عنصر كتالوج");
      const { entityType, entityId, targetStatus, reasonAr } = payload;
      let entityCode = entityId;
      let entityName = entityId;
      let prevStatus: "ACTIVE" | "ARCHIVED" = "ACTIVE";

      if (entityType === "MODEL") {
        const item = draft.models.find((m) => m.id === entityId);
        if (!item) throw new CatalogStudioServiceError("الموديل غير موجود.", 404);
        prevStatus = item.status;
        item.status = targetStatus;
        item.updatedAt = nowIso;
        item.updatedBy = roleMeta.actorName;
        entityCode = item.code;
        entityName = item.nameAr;
      } else if (entityType === "FINISH") {
        const item = draft.finishes.find((f) => f.id === entityId);
        if (!item) throw new CatalogStudioServiceError("اللون غير موجود.", 404);
        prevStatus = item.status;
        item.status = targetStatus;
        item.updatedAt = nowIso;
        item.updatedBy = roleMeta.actorName;
        entityCode = item.sku;
        entityName = item.nameAr;
      } else if (entityType === "LOCK") {
        const item = draft.locks.find((l) => l.id === entityId);
        if (!item) throw new CatalogStudioServiceError("القفل غير موجود.", 404);
        prevStatus = item.status;
        item.status = targetStatus;
        item.updatedAt = nowIso;
        item.updatedBy = roleMeta.actorName;
        entityCode = item.code;
        entityName = item.nameAr;
      } else if (entityType === "FRAME_TRIM") {
        const item = draft.framesAndTrims.find((ft) => ft.id === entityId);
        if (!item) throw new CatalogStudioServiceError("المكون غير موجود.", 404);
        prevStatus = item.status;
        item.status = targetStatus;
        item.updatedAt = nowIso;
        item.updatedBy = roleMeta.actorName;
        entityCode = item.code;
        entityName = item.nameAr;
      } else if (entityType === "MATERIAL") {
        const item = draft.materials.find((m) => m.id === entityId);
        if (!item) throw new CatalogStudioServiceError("المادة غير موجودة.", 404);
        prevStatus = item.status;
        item.status = targetStatus;
        item.updatedAt = nowIso;
        item.updatedBy = roleMeta.actorName;
        entityCode = item.code;
        entityName = item.nameAr;
      }

      if (prevStatus === targetStatus) {
        return {
          ok: true,
          messageAr: "العنصر بالفعل في الحالة المطلوبة.",
          workspace: await getCatalogStudioWorkspace(role),
        };
      }

      await persistDraftAndAudit(draft, {
        entityType,
        entityId,
        entityCode,
        changeType: targetStatus === "ARCHIVED" ? "ARCHIVED" : "REACTIVATED",
        oldValueAr: prevStatus === "ACTIVE" ? "نشط" : "مؤرشف",
        newValueAr: targetStatus === "ACTIVE" ? "نشط" : "مؤرشف (دون حذف تاريخي)",
        reasonAr:
          reasonAr?.trim() ||
          (targetStatus === "ARCHIVED"
            ? "أرشفة العنصر ضمن المسودة مع الحفاظ على السجلات التاريخية"
            : "إعادة تنشيط العنصر ضمن المسودة"),
      });

      return {
        ok: true,
        messageAr:
          targetStatus === "ARCHIVED"
            ? `تمت أرشفة «${entityName}» داخل المسودة (دون حذفه أو تغيير الطلبات المعتمدة).`
            : `تمت إعادة تنشيط «${entityName}» داخل المسودة.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "PUBLISH_DRAFT": {
      if (!roleMeta.canPublishVersion) {
        throw new CatalogStudioServiceError(
          `غير مصرح لدور «${roleMeta.titleAr}» بنشر إصدار جديد للكتالوج.`,
          403,
          "FORBIDDEN_PUBLISH"
        );
      }

      // Idempotency guard against duplicate clicks publishing the same draft twice!
      if (
        payload.idempotencyKey &&
        state.lastPublishIdempotencyKey === payload.idempotencyKey
      ) {
        return {
          ok: true,
          messageAr: `تم تنفيذ النشر مسبقاً للإصدار ${state.currentPublishedVersion} (حماية منع التكرار).`,
          publishedVersionCode: state.currentPublishedVersion,
          workspace: await getCatalogStudioWorkspace(role),
        };
      }

      const diff = computeCatalogDiff(published, draft);
      if (diff.totalChanges === 0) {
        throw new CatalogStudioServiceError(
          "لا توجد تعديلات غير منشورة بين المسودة والإصدار المنشور الحالي.",
          400,
          "NO_CHANGES_TO_PUBLISH"
        );
      }

      const validationErrors = validateCatalogForPublish(draft, published);
      const blocking = validationErrors.filter((e) => e.severity === "blocking");
      if (blocking.length > 0) {
        throw new CatalogStudioServiceError(
          `تعذر النشر: يوجد ${blocking.length} خطأ مانع يجب معالجته أولاً (${blocking[0]!.messageAr}).`,
          422,
          "PUBLISH_VALIDATION_BLOCKED",
          { blockingErrors: blocking }
        );
      }

      const newVerCode = nextVersionCode(state.currentPublishedVersion);
      const newDraftCodeStr = nextDraftCode(newVerCode);
      const publishedCopy: CatalogSnapshotPayload = {
        ...structuredClone(draft),
        versionCode: newVerCode,
      };
      const freshNextDraft: CatalogSnapshotPayload = {
        ...structuredClone(publishedCopy),
        versionCode: newDraftCodeStr,
      };

      await prisma.$transaction(async (tx) => {
        // Mark previous published version SUPERSEDED (NEVER delete or overwrite history!)
        await tx.catalogStudioVersion.updateMany({
          where: { status: "PUBLISHED" },
          data: { status: "SUPERSEDED" },
        });

        await tx.catalogStudioVersion.create({
          data: {
            versionCode: newVerCode,
            previousVersionCode: state.currentPublishedVersion,
            status: "PUBLISHED",
            summaryAr:
              payload.summaryAr.trim() ||
              `نشر الإصدار ${newVerCode} متضمناً ${diff.totalChanges} تعديلاً معتمداً.`,
            changedItemsCount: diff.totalChanges,
            diffSummaryJson: diff as unknown as Prisma.InputJsonValue,
            snapshotJson: publishedCopy as unknown as Prisma.InputJsonValue,
            publishedBy: roleMeta.actorName,
            publishedByRole: role,
            publishedAt: now,
            idempotencyKey: payload.idempotencyKey ?? null,
            source: "LIVE",
          },
        });

        await tx.catalogStudioState.update({
          where: { id: "singleton" },
          data: {
            currentPublishedVersion: newVerCode,
            activeDraftCode: newDraftCodeStr,
            publishedSnapshotJson: publishedCopy as unknown as Prisma.InputJsonValue,
            draftSnapshotJson: freshNextDraft as unknown as Prisma.InputJsonValue,
            draftUpdatedAt: now,
            draftUpdatedBy: roleMeta.actorName,
            lastPublishIdempotencyKey: payload.idempotencyKey ?? newVerCode,
            // approvedOrderSnapshotsJson is STRICTLY UNTOUCHED!
          },
        });

        await tx.catalogStudioAuditEvent.create({
          data: {
            eventId: makeEventId(),
            idempotencyKey: payload.idempotencyKey
              ? `AUD-PUB-${payload.idempotencyKey}`
              : null,
            entityType: "VERSION",
            entityId: newVerCode,
            entityCode: newVerCode,
            changeType: "PUBLISHED",
            oldValueAr: state.currentPublishedVersion,
            newValueAr: `${newVerCode} (${diff.totalChanges} تعديلاً معتمداً)`,
            reasonAr:
              payload.summaryAr.trim() ||
              `اعتماد ونشر الإصدار ${newVerCode} للطلبات المستقبلية`,
            versionOrDraftRef: newVerCode,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: role,
            detailsJson: {
              changedItemsCount: diff.totalChanges,
              previousVersion: state.currentPublishedVersion,
            } as unknown as Prisma.InputJsonValue,
            source: "LIVE",
            occurredAt: now,
          },
        });

        // Soft sync published finish availability threshold & model incompatibility to Screen 14 InventoryCatalogItem
        // STRICT INVARIANT: NEVER touches openingBalance, movements, or physical stock!
        for (const fin of publishedCopy.finishes) {
          const incompatibleModels = publishedCopy.compatibilityRules
            .filter((c) => c.finishCode === fin.code && !c.compatible)
            .map((c) => c.modelCode);
          await tx.inventoryCatalogItem.updateMany({
            where: { materialId: fin.linkedMaterialId, isDecorativeFilm: true },
            data: {
              customerAvailabilityThreshold: fin.customerAvailabilityThreshold,
              customerVisibilityEnabled:
                fin.status === "ACTIVE" && fin.visibilityPolicy !== "ALWAYS_HIDDEN",
              incompatibleModels,
            },
          });
        }

        // Notify Screen 02 Executive Dashboard Activity Log
        await tx.factoryActivityLog.create({
          data: {
            eventType: "CATALOG_VERSION_PUBLISHED",
            titleAr: `نشر إصدار الكتالوج الصناعي ${newVerCode}`,
            descriptionAr: `${roleMeta.actorName} نشر ${newVerCode} (${diff.totalChanges} تعديلاً) للطلبات الجديدة مع حفظ جميع لقطات الطلبات المعتمدة السابقة.`,
            actorName: roleMeta.actorName,
            actorRole: role,
          },
        });
      });

      return {
        ok: true,
        publishedVersionCode: newVerCode,
        messageAr: `تم نشر الإصدار الجديد «${newVerCode}» بنجاح (${diff.totalChanges} تعديلاً) مع حفظ الإصدار السابق «${state.currentPublishedVersion}» وجميع الطلبات المعتمدة.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "CREATE_DRAFT_FROM_VERSION": {
      assertFactoryManagerEdit(role, "إنشاء مسودة من إصدار تاريخي");
      const ver = await prisma.catalogStudioVersion.findUnique({
        where: { versionCode: payload.sourceVersionCode },
      });
      if (!ver) {
        throw new CatalogStudioServiceError(
          `الإصدار (${payload.sourceVersionCode}) غير موجود.`,
          404
        );
      }
      const restoredSnapshot: CatalogSnapshotPayload = {
        ...structuredClone(ver.snapshotJson as unknown as CatalogSnapshotPayload),
        versionCode: state.activeDraftCode,
      };
      await persistDraftAndAudit(restoredSnapshot, {
        entityType: "DRAFT",
        entityId: state.activeDraftCode,
        entityCode: payload.sourceVersionCode,
        changeType: "DRAFT_FROM_VERSION",
        oldValueAr: state.activeDraftCode,
        newValueAr: `مسودة مشتقة من ${payload.sourceVersionCode} (لم يُستبدل الإصدار المنشور الحالي ${state.currentPublishedVersion})`,
        reasonAr:
          payload.reasonAr?.trim() ||
          `إنشاء مسودة مراجعة انطلاقاً من الإصدار التاريخي ${payload.sourceVersionCode}`,
      });

      return {
        ok: true,
        messageAr: `تم إنشاء مسودة جديدة من الإصدار التاريخي «${payload.sourceVersionCode}» — يبقى الإصدار المنشور «${state.currentPublishedVersion}» سارياً حتى النشر.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "DISCARD_DRAFT_CHANGES": {
      assertFactoryManagerEdit(role, "تجاهل تعديلات المسودة");
      const resetDraft: CatalogSnapshotPayload = {
        ...structuredClone(published),
        versionCode: state.activeDraftCode,
      };
      await persistDraftAndAudit(resetDraft, {
        entityType: "DRAFT",
        entityId: state.activeDraftCode,
        entityCode: state.activeDraftCode,
        changeType: "DRAFT_SAVED",
        oldValueAr: "مسودة معدلة",
        newValueAr: `مطابقة للإصدار المنشور ${state.currentPublishedVersion}`,
        reasonAr: payload.reasonAr ?? "إلغاء التعديلات غير المنشورة وإعادة ضبط المسودة",
      });
      return {
        ok: true,
        messageAr: `تمت إعادة ضبط المسودة لتطابق الإصدار المنشور الحالي (${state.currentPublishedVersion}).`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }

    case "APPLY_IMPORTED_CATALOG": {
      assertFactoryManagerEdit(role, "استيراد ملف كتالوج JSON");
      if (!payload.confirmOverwriteDraft) {
        throw new CatalogStudioServiceError(
          "يجب تأكيد تطبيق بيانات الاستيراد على المسودة بعد مراجعة الفروقات والتعارضات.",
          400
        );
      }
      const preview = validateCatalogImportJson(
        payload.rawJsonText,
        published,
        draft
      );
      if (!preview.valid || !preview.normalizedDraftSnapshot) {
        throw new CatalogStudioServiceError(
          `تعذر استيراد JSON لوجود أخطاء تحقق: ${preview.errors[0] ?? "بنية غير صالحة"}`,
          422,
          "IMPORT_VALIDATION_FAILED",
          { errors: preview.errors }
        );
      }

      const importedDraft: CatalogSnapshotPayload = {
        ...preview.normalizedDraftSnapshot,
        versionCode: state.activeDraftCode,
      };

      await persistDraftAndAudit(importedDraft, {
        entityType: "IMPORT",
        entityId: state.activeDraftCode,
        entityCode: preview.sourceCatalogVersion ?? "JSON-IMPORT",
        changeType: "IMPORTED",
        oldValueAr: `${draft.models.length} موديل / ${draft.bomRules.length} قاعدة BOM`,
        newValueAr: `${importedDraft.models.length} موديل / ${importedDraft.bomRules.length} قاعدة BOM (ضمن المسودة دون تكرار)`,
        reasonAr: "استيراد بيانات كتالوج JSON متحققة إلى المسودة بعد تأكيد المدير",
      });

      return {
        ok: true,
        messageAr: `تم استيراد بيانات الكتالوج (${importedDraft.models.length} موديل، ${importedDraft.bomRules.length} قاعدة BOM) إلى المسودة بنجاح دون تكرار عناصر أو سجلات نشر.`,
        workspace: await getCatalogStudioWorkspace(role),
      };
    }
  }
}
