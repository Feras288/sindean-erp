import { Prisma } from "@prisma/client";
import {
  buildFallbackCatalogRef,
  seedRulesStudioData,
} from "../../../prisma/seed-rules-studio";
import { PRODUCTION_STATIONS_ORDER } from "@/domain/production-board/config";
import type { ProductionStationCode } from "@/domain/production-board/types";
import {
  DEMO_FACTORY_WORKERS,
  RULES_STUDIO_ROLES,
  STATION_CODE_TO_NAME_AR,
} from "@/domain/rules-studio/config";
import {
  computeRulesStudioDiff,
  detectRuleConflictsAndValidationErrors,
  evaluatePublishGate,
  executeSingleTestCase,
  reorderStationConfigurations,
  runRuleTestCases,
  validateRulesImportJson,
} from "@/domain/rules-studio/engine";
import {
  RULES_STUDIO_SCHEMA_VERSION,
  type BusinessRule,
  type FrozenApprovedOrderRef,
  type FrozenHistoricalOperationRef,
  type QualityDefectReasonConfig,
  type RulesDiffSummary,
  type RulesStudioAuditEventDto,
  type RulesStudioCatalogRef,
  type RulesStudioRoleKey,
  type RulesStudioSnapshotPayload,
  type RulesStudioVersionDto,
  type RulesStudioWorkspaceResponse,
  type RuleTestCase,
  type RuleTestRun,
  type StaleThresholdPolicy,
  type StationConfiguration,
} from "@/domain/rules-studio/types";
import { getPublishedCatalogForConsumers } from "./catalog-studio-service";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export class RulesStudioServiceError extends Error {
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
    this.name = "RulesStudioServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type RulesStudioActionPayload =
  | {
      action: "UPSERT_RULE";
      role: RulesStudioRoleKey;
      rule: BusinessRule;
      isNew?: boolean;
      reasonAr?: string;
    }
  | {
      action: "DUPLICATE_RULE_TO_DRAFT";
      role: RulesStudioRoleKey;
      sourceRuleId: string;
    }
  | {
      action: "TOGGLE_RULE_ENABLED";
      role: RulesStudioRoleKey;
      ruleId: string;
      enabled: boolean;
      reasonAr?: string;
    }
  | {
      action: "DELETE_DRAFT_RULE";
      role: RulesStudioRoleKey;
      ruleId: string;
      reasonAr?: string;
    }
  | {
      action: "UPDATE_STATION_CONFIG";
      role: RulesStudioRoleKey;
      station: StationConfiguration;
      reasonAr?: string;
    }
  | {
      action: "REORDER_STATIONS";
      role: RulesStudioRoleKey;
      fromIndex: number;
      toIndex: number;
      reasonAr?: string;
    }
  | {
      action: "UPDATE_STALE_POLICY";
      role: RulesStudioRoleKey;
      stalePolicy: StaleThresholdPolicy;
      reasonAr?: string;
    }
  | {
      action: "UPSERT_DEFECT_REASON";
      role: RulesStudioRoleKey;
      defectReason: QualityDefectReasonConfig;
      isNew?: boolean;
      reasonAr?: string;
    }
  | {
      action: "TOGGLE_DEFECT_REASON_STATUS";
      role: RulesStudioRoleKey;
      reasonId: string;
      activeStatus: "ACTIVE" | "INACTIVE";
      reasonAr?: string;
    }
  | {
      action: "UPSERT_TEST_CASE";
      role: RulesStudioRoleKey;
      testCase: RuleTestCase;
      isNew?: boolean;
    }
  | {
      action: "DELETE_TEST_CASE";
      role: RulesStudioRoleKey;
      testId: string;
    }
  | {
      action: "RUN_TEST_CASES";
      role: RulesStudioRoleKey;
      target?: "draft" | "published";
      singleTestId?: string;
    }
  | {
      action: "PUBLISH_DRAFT";
      role: RulesStudioRoleKey;
      idempotencyKey?: string;
      summaryAr: string;
    }
  | {
      action: "CREATE_DRAFT_FROM_VERSION";
      role: RulesStudioRoleKey;
      sourceVersionCode: string;
      reasonAr?: string;
    }
  | {
      action: "DISCARD_DRAFT_CHANGES";
      role: RulesStudioRoleKey;
      reasonAr?: string;
    }
  | {
      action: "APPLY_IMPORTED_RULES";
      role: RulesStudioRoleKey;
      rawJsonText: string;
      confirmOverwriteDraft: boolean;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: RulesStudioRoleKey;
    };

function makeEventId(): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `RUL-AUD-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

function nextVersionCode(currentCode: string): string {
  const m = /^RULES-V(\d+)$/i.exec(currentCode.trim());
  const num = m ? Number(m[1]) : 2;
  return `RULES-V${num + 1}`;
}

function nextDraftCode(publishedVersionCode: string): string {
  return `${nextVersionCode(publishedVersionCode)}-DRAFT`;
}

async function loadLiveCatalogRef(): Promise<RulesStudioCatalogRef> {
  try {
    const pub = await getPublishedCatalogForConsumers(true);
    const compatibilityByPair: Record<
      string,
      { compatible: boolean; blockReasonAr: string | null }
    > = {};
    for (const c of pub.compatibilityRules) {
      compatibilityByPair[`${c.modelCode}::${c.finishCode}`] = {
        compatible: c.compatible,
        blockReasonAr: c.blockReasonAr,
      };
    }
    return {
      catalogVersion: pub.catalogVersion,
      models: pub.models,
      finishes: pub.finishes,
      locks: pub.locks,
      framesAndTrims: pub.framesAndTrims,
      materials: pub.materials ?? buildFallbackCatalogRef().materials,
      compatibilityByPair,
      vatRate: pub.pricingPolicy?.vatRate ?? 0.15,
    };
  } catch (err) {
    console.warn("[rules-studio] Falling back to seeded catalog ref:", err);
    return buildFallbackCatalogRef();
  }
}

function sanitizeSnapshotForRole(
  snapshot: RulesStudioSnapshotPayload,
  role: RulesStudioRoleKey
): RulesStudioSnapshotPayload {
  const perms = RULES_STUDIO_ROLES[role];
  if (!perms.canAccessStudio) {
    return {
      ...snapshot,
      rules: [],
      stationConfigurations: [],
      defectReasons: [],
    };
  }
  if (perms.canViewAllRules) {
    return snapshot;
  }
  // Coordinator: strictly expose only NUMERIC_RANGE & COMPATIBILITY rules for config interpretation — strip BOM, Pricing, Routing, Stations!
  return {
    ...snapshot,
    rules: snapshot.rules.filter(
      (r) => r.ruleType === "NUMERIC_RANGE" || r.ruleType === "COMPATIBILITY"
    ),
    stationConfigurations: [],
    defectReasons: [],
  };
}

export async function getRulesStudioWorkspace(
  role: RulesStudioRoleKey = "factory_manager"
): Promise<RulesStudioWorkspaceResponse> {
  if (!isAutoSeedDisabled()) {
    await seedRulesStudioData(prisma, false);
  }

  const [state, versionRows, auditRows, catalogRef] = await Promise.all([
    prisma.rulesStudioState.findUniqueOrThrow({ where: { id: "singleton" } }),
    prisma.rulesStudioVersion.findMany({
      orderBy: { publishedAt: "desc" },
      take: 30,
    }),
    prisma.rulesStudioAuditEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: 150,
    }),
    loadLiveCatalogRef(),
  ]);

  const perms = RULES_STUDIO_ROLES[role] ?? RULES_STUDIO_ROLES.factory_manager;
  const restrictedExternalRole = !perms.canAccessStudio;

  const rawPublished = state.publishedSnapshotJson as unknown as RulesStudioSnapshotPayload;
  const rawDraft = state.draftSnapshotJson as unknown as RulesStudioSnapshotPayload;
  const rawTestCases = state.testCasesJson as unknown as RuleTestCase[];
  const rawLastTestRun = (state.lastTestRunJson as unknown as RuleTestRun | null) ?? null;
  const rawTestHistory = (state.testRunHistoryJson as unknown as RuleTestRun[]) ?? [];
  const rawApprovedOrders =
    state.approvedOrderSnapshotsJson as unknown as FrozenApprovedOrderRef[];
  const rawHistoricalOps =
    state.historicalOperationsJson as unknown as FrozenHistoricalOperationRef[];

  const publishedSnapshot = sanitizeSnapshotForRole(rawPublished, role);
  const draftSnapshot = perms.canViewAllRules
    ? sanitizeSnapshotForRole(rawDraft, role)
    : publishedSnapshot;

  const versions: RulesStudioVersionDto[] = perms.canViewAuditAndVersions
    ? versionRows.map((v) => ({
        versionCode: v.versionCode,
        previousVersionCode: v.previousVersionCode,
        linkedCatalogVersion: v.linkedCatalogVersion,
        status: v.status === "SUPERSEDED" ? "SUPERSEDED" : "PUBLISHED",
        summaryAr: v.summaryAr,
        changedItemsCount: v.changedItemsCount,
        diffSummary: v.diffSummaryJson as unknown as RulesDiffSummary,
        snapshot: v.snapshotJson as unknown as RulesStudioSnapshotPayload,
        validationSummary:
          v.validationSummaryJson as unknown as RulesStudioVersionDto["validationSummary"],
        testRunReference:
          (v.testRunReferenceJson as unknown as RulesStudioVersionDto["testRunReference"]) ??
          null,
        publishedBy: v.publishedBy,
        publishedByRole: v.publishedByRole,
        publishedAt: v.publishedAt.toISOString(),
        source:
          v.source === "LIVE" || v.source === "IMPORTED_JSON"
            ? v.source
            : "SEEDED",
      }))
    : [];

  const auditEvents: RulesStudioAuditEventDto[] = perms.canViewAuditAndVersions
    ? auditRows.map((a) => ({
        eventId: a.eventId,
        entityType: a.entityType as RulesStudioAuditEventDto["entityType"],
        entityId: a.entityId,
        entityCode: a.entityCode,
        action: a.action,
        previousValueAr: a.previousValueAr,
        nextValueAr: a.nextValueAr,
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
    schemaVersion: RULES_STUDIO_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    role,
    restrictedExternalRole,
    currentPublishedVersion: state.currentPublishedVersion,
    activeDraftCode: state.activeDraftCode,
    draftRevision: state.draftRevision,
    draftUpdatedAt: state.draftUpdatedAt.toISOString(),
    draftUpdatedBy: state.draftUpdatedBy,
    publishedSnapshot,
    draftSnapshot,
    testCases: restrictedExternalRole
      ? []
      : perms.canViewBomAndPricingInternal
        ? rawTestCases
        : rawTestCases.filter(
            (t) => t.category === "COMPATIBILITY" || t.category === "NUMERIC_RANGE"
          ),
    lastTestRun: restrictedExternalRole ? null : rawLastTestRun,
    testRunHistory: perms.canViewAuditAndVersions ? rawTestHistory : [],
    workersDirectory: perms.canViewStationsAndQuality ? DEMO_FACTORY_WORKERS : [],
    catalogRef: {
      ...catalogRef,
      materials: perms.canViewBomAndPricingInternal ? catalogRef.materials : [],
    },
    approvedOrderSnapshots: restrictedExternalRole ? [] : rawApprovedOrders,
    historicalOperations: perms.canViewStationsAndQuality ? rawHistoricalOps : [],
    versions,
    auditEvents,
  };
}

/**
 * Published SINDEAN Rules & Station Policies Consumer Endpoint for downstream screens
 * (03-configurator, 10-production-board, 11-station, 12-quality, 13-delays).
 * Strictly serves ONLY the active PUBLISHED snapshot — NEVER unpublished draft edits!
 */
export async function getPublishedRulesForConsumers(includeInternal = false) {
  if (!isAutoSeedDisabled()) {
    await seedRulesStudioData(prisma, false);
  }
  const state = await prisma.rulesStudioState.findUniqueOrThrow({
    where: { id: "singleton" },
  });
  const published = state.publishedSnapshotJson as unknown as RulesStudioSnapshotPayload;

  return {
    schemaVersion: RULES_STUDIO_SCHEMA_VERSION,
    rulesVersion: state.currentPublishedVersion,
    linkedCatalogVersion: published.linkedCatalogVersion,
    generatedAt: new Date().toISOString(),
    validationRules: published.rules.filter(
      (r) =>
        r.enabled &&
        (r.ruleType === "NUMERIC_RANGE" || r.ruleType === "COMPATIBILITY")
    ),
    ...(includeInternal
      ? {
          allPublishedRules: published.rules,
          stationConfigurations: published.stationConfigurations,
          stalePolicy: published.stalePolicy,
          defectReasons: published.defectReasons,
        }
      : {}),
  };
}

function assertRolePermission(
  role: RulesStudioRoleKey,
  check: keyof typeof RULES_STUDIO_ROLES.factory_manager,
  actionLabelAr: string
) {
  const perms = RULES_STUDIO_ROLES[role];
  if (!perms || !perms[check]) {
    throw new RulesStudioServiceError(
      `غير مصرح لدور «${perms?.titleAr ?? role}» بتنفيذ إجراء «${actionLabelAr}». هذه الصلاحية محصورة بمدير المصنع.`,
      403,
      "FORBIDDEN_ROLE"
    );
  }
}

export async function executeRulesStudioAction(
  payload: RulesStudioActionPayload
): Promise<{
  ok: true;
  messageAr: string;
  publishedVersionCode?: string;
  testRun?: RuleTestRun;
  workspace: RulesStudioWorkspaceResponse;
}> {
  if (!isAutoSeedDisabled()) {
    await seedRulesStudioData(prisma, false);
  }
  const role = payload.role;
  const roleMeta = RULES_STUDIO_ROLES[role];
  if (!roleMeta) {
    throw new RulesStudioServiceError("دور المستخدم غير معروف.", 400, "INVALID_ROLE");
  }

  const now = new Date();
  const nowIso = now.toISOString();

  if (payload.action === "RESET_DEMO_DATA") {
    assertRolePermission(role, "canEditDraftRules", "إعادة ضبط بيانات القواعد التجريبية");
    await seedRulesStudioData(prisma, true);
    return {
      ok: true,
      messageAr: "تمت إعادة ضبط استوديو القواعد والمحطات إلى الوضع المرجعي بنجاح.",
      workspace: await getRulesStudioWorkspace(role),
    };
  }

  const [state, catalogRef] = await Promise.all([
    prisma.rulesStudioState.findUniqueOrThrow({ where: { id: "singleton" } }),
    loadLiveCatalogRef(),
  ]);

  const published = state.publishedSnapshotJson as unknown as RulesStudioSnapshotPayload;
  const draft: RulesStudioSnapshotPayload = structuredClone(
    state.draftSnapshotJson as unknown as RulesStudioSnapshotPayload
  );
  const testCases: RuleTestCase[] = structuredClone(
    state.testCasesJson as unknown as RuleTestCase[]
  );
  const lastTestRun = (state.lastTestRunJson as unknown as RuleTestRun | null) ?? null;
  const testRunHistory = (state.testRunHistoryJson as unknown as RuleTestRun[]) ?? [];

  const persistDraftBumpRevision = async (
    updatedDraft: RulesStudioSnapshotPayload,
    audit: {
      entityType: RulesStudioAuditEventDto["entityType"];
      entityId: string;
      entityCode: string;
      action: string;
      previousValueAr: string | null;
      nextValueAr: string | null;
      reasonAr?: string | null;
      details?: Record<string, unknown> | null;
    }
  ) => {
    const nextRev = state.draftRevision + 1;
    await prisma.$transaction(async (tx) => {
      await tx.rulesStudioState.update({
        where: { id: "singleton" },
        data: {
          draftSnapshotJson: updatedDraft as unknown as Prisma.InputJsonValue,
          draftRevision: nextRev,
          draftUpdatedAt: now,
          draftUpdatedBy: roleMeta.actorName,
        },
      });
      await tx.rulesStudioAuditEvent.create({
        data: {
          eventId: makeEventId(),
          entityType: audit.entityType,
          entityId: audit.entityId,
          entityCode: audit.entityCode,
          action: audit.action,
          previousValueAr: audit.previousValueAr,
          nextValueAr: audit.nextValueAr,
          reasonAr: audit.reasonAr ?? null,
          versionOrDraftRef: `${state.activeDraftCode} (#${nextRev})`,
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
    case "UPSERT_RULE": {
      assertRolePermission(role, "canEditDraftRules", "إنشاء أو تحرير قاعدة");
      const r = payload.rule;
      const codeUpper = r.ruleCode.trim().toUpperCase();
      if (!codeUpper || !r.nameAr.trim()) {
        throw new RulesStudioServiceError("رمز القاعدة واسمها العربي حقول إلزامية.", 400);
      }

      const dup = draft.rules.find(
        (item) => item.ruleId !== r.ruleId && item.ruleCode.toUpperCase() === codeUpper
      );
      if (dup) {
        throw new RulesStudioServiceError(
          `رمز القاعدة «${codeUpper}» مستخدم بالفعل ويجب أن يكون فريداً ومستقراً.`,
          409,
          "DUPLICATE_RULE_CODE"
        );
      }

      const existingIdx = draft.rules.findIndex((item) => item.ruleId === r.ruleId);
      const prev = existingIdx >= 0 ? draft.rules[existingIdx] : null;
      const wasPublished = published.rules.some(
        (pr) => pr.ruleCode.toUpperCase() === codeUpper
      );

      const cleanRule: BusinessRule = {
        ...r,
        ruleCode: codeUpper,
        nameAr: r.nameAr.trim(),
        descriptionAr: r.descriptionAr.trim(),
        userMessageAr: r.userMessageAr.trim(),
        priority: Number.isFinite(r.priority) ? Math.max(1, Math.min(999, Math.trunc(r.priority))) : 50,
        version: state.activeDraftCode,
        historicallyPublished: Boolean(prev?.historicallyPublished || wasPublished),
        editReasonAr: payload.reasonAr?.trim() || r.editReasonAr || null,
        lastModifiedBy: roleMeta.actorName,
        lastModifiedAt: nowIso,
      };

      if (existingIdx >= 0) {
        draft.rules[existingIdx] = cleanRule;
      } else {
        draft.rules.push(cleanRule);
      }

      const actionKind = !prev
        ? "RULE_CREATED"
        : prev.severity !== cleanRule.severity
          ? "RULE_SEVERITY_UPDATED"
          : JSON.stringify(prev.conditionTree) !== JSON.stringify(cleanRule.conditionTree)
            ? "RULE_CONDITION_UPDATED"
            : JSON.stringify(prev.actionDefinition) !==
                JSON.stringify(cleanRule.actionDefinition)
              ? "RULE_ACTION_UPDATED"
              : prev.userMessageAr !== cleanRule.userMessageAr
                ? "RULE_MESSAGE_UPDATED"
                : "RULE_UPDATED";

      await persistDraftBumpRevision(draft, {
        entityType: "RULE",
        entityId: cleanRule.ruleId,
        entityCode: cleanRule.ruleCode,
        action: actionKind,
        previousValueAr: prev
          ? `${prev.nameAr} (${prev.severity} | ${prev.enabled ? "نشطة" : "معطلة"})`
          : null,
        nextValueAr: `${cleanRule.nameAr} (${cleanRule.severity} | ${cleanRule.enabled ? "نشطة" : "معطلة"})`,
        reasonAr:
          payload.reasonAr?.trim() ||
          (prev ? "تعديل القاعدة ضمن المسودة (يتطلب إعادة تشغيل الاختبارات قبل النشر)" : "إنشاء قاعدة جديدة في المسودة"),
      });

      return {
        ok: true,
        messageAr: prev
          ? `تم حفظ تعديل القاعدة «${cleanRule.ruleCode}» في المسودة (${state.activeDraftCode}). أعد تشغيل الاختبارات قبل النشر.`
          : `تمت إضافة القاعدة الجديدة «${cleanRule.ruleCode}» إلى المسودة بنجاح.`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "DUPLICATE_RULE_TO_DRAFT": {
      assertRolePermission(role, "canEditDraftRules", "نسخ قاعدة إلى المسودة");
      const src = draft.rules.find((r) => r.ruleId === payload.sourceRuleId);
      if (!src) {
        throw new RulesStudioServiceError("القاعدة الأصلية غير موجودة.", 404);
      }
      let suffix = 1;
      let newCode = `${src.ruleCode}-COPY`;
      while (draft.rules.some((r) => r.ruleCode.toUpperCase() === newCode)) {
        suffix += 1;
        newCode = `${src.ruleCode}-C${suffix}`;
      }
      const copy: BusinessRule = {
        ...structuredClone(src),
        ruleId: `rule-copy-${Date.now().toString(36)}`,
        ruleCode: newCode,
        nameAr: `${src.nameAr} (نسخة مسودة)`,
        enabled: false,
        historicallyPublished: false,
        version: state.activeDraftCode,
        lastModifiedBy: roleMeta.actorName,
        lastModifiedAt: nowIso,
      };
      draft.rules.push(copy);

      await persistDraftBumpRevision(draft, {
        entityType: "RULE",
        entityId: copy.ruleId,
        entityCode: copy.ruleCode,
        action: "RULE_DUPLICATED",
        previousValueAr: src.ruleCode,
        nextValueAr: `${copy.ruleCode} (مسودة معطّلة مبدئياً لمنع التعارض)`,
        reasonAr: `إنشاء نسخة مسودة من القاعدة ${src.ruleCode}`,
      });

      return {
        ok: true,
        messageAr: `تم إنشاء نسخة مسودة «${copy.ruleCode}» (معطلة مبدئياً لتفادي التعارض حتى تحريرها).`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "TOGGLE_RULE_ENABLED": {
      assertRolePermission(role, "canEditDraftRules", "تفعيل أو تعطيل قاعدة");
      const target = draft.rules.find((r) => r.ruleId === payload.ruleId);
      if (!target) {
        throw new RulesStudioServiceError("القاعدة المطلوبة غير موجودة.", 404);
      }
      const prevEnabled = target.enabled;
      target.enabled = payload.enabled;
      target.lastModifiedBy = roleMeta.actorName;
      target.lastModifiedAt = nowIso;

      await persistDraftBumpRevision(draft, {
        entityType: "RULE",
        entityId: target.ruleId,
        entityCode: target.ruleCode,
        action: payload.enabled ? "RULE_ENABLED" : "RULE_DISABLED",
        previousValueAr: prevEnabled ? "نشطة" : "معطّلة",
        nextValueAr: payload.enabled ? "نشطة" : "معطّلة (دون محو السجل التاريخي)",
        reasonAr:
          payload.reasonAr?.trim() ||
          (payload.enabled
            ? "إعادة تفعيل القاعدة في المسودة"
            : "تعطيل القاعدة في المسودة مع حفظ سجلها التاريخي"),
      });

      return {
        ok: true,
        messageAr: payload.enabled
          ? `تم تفعيل القاعدة «${target.ruleCode}» في المسودة.`
          : `تم تعطيل القاعدة «${target.ruleCode}» في المسودة (مع الحفاظ على تاريخها المنشور).`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "DELETE_DRAFT_RULE": {
      assertRolePermission(role, "canEditDraftRules", "حذف قاعدة مسودة");
      const idx = draft.rules.findIndex((r) => r.ruleId === payload.ruleId);
      if (idx < 0) {
        throw new RulesStudioServiceError("القاعدة غير موجودة.", 404);
      }
      const target = draft.rules[idx]!;
      const isPublishedRule =
        target.historicallyPublished ||
        published.rules.some((pr) => pr.ruleCode === target.ruleCode);
      if (isPublishedRule) {
        throw new RulesStudioServiceError(
          `لا يُسمح بحذف القاعدة المنشورة تاريخياً «${target.ruleCode}». يمكنك تعطيلها عبر المسودة للحفاظ على التاريخ.`,
          409,
          "CANNOT_DELETE_PUBLISHED_RULE"
        );
      }
      draft.rules.splice(idx, 1);

      await persistDraftBumpRevision(draft, {
        entityType: "RULE",
        entityId: target.ruleId,
        entityCode: target.ruleCode,
        action: "DRAFT_RULE_DELETED",
        previousValueAr: `${target.ruleCode} — ${target.nameAr}`,
        nextValueAr: "تمت إزالتها من المسودة قبل النشر",
        reasonAr: payload.reasonAr?.trim() || "حذف قاعدة مسودة غير منشورة",
      });

      return {
        ok: true,
        messageAr: `تمت إزالة قاعدة المسودة غير المنشورة «${target.ruleCode}».`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "UPDATE_STATION_CONFIG": {
      assertRolePermission(role, "canEditStationsAndQuality", "تعديل إعدادات محطة إنتاج");
      const st = payload.station;
      if (!Number.isFinite(st.expectedDurationMinutes) || st.expectedDurationMinutes <= 0) {
        throw new RulesStudioServiceError(
          "المدة المرجعية للمحطة يجب أن تكون رقماً موجباً أكبر من صفر.",
          400
        );
      }
      if (
        st.staleThresholdOverrideHours !== null &&
        (!Number.isFinite(st.staleThresholdOverrideHours) ||
          st.staleThresholdOverrideHours < 1 ||
          st.staleThresholdOverrideHours > 72)
      ) {
        throw new RulesStudioServiceError(
          "استثناء حد الركود للمحطة يجب أن يكون بين 1 و 72 ساعة.",
          400
        );
      }
      const idx = draft.stationConfigurations.findIndex(
        (item) => item.stationCode === st.stationCode
      );
      if (idx < 0) {
        throw new RulesStudioServiceError("المحطة غير موجودة.", 404);
      }
      const prev = draft.stationConfigurations[idx]!;
      const validWorkerIds = new Set(DEMO_FACTORY_WORKERS.map((w) => w.workerId));
      const cleanWorkers = Array.from(
        new Set(st.assignedWorkerIds.filter((id) => validWorkerIds.has(id)))
      );
      if (cleanWorkers.length === 0) {
        throw new RulesStudioServiceError(
          "يجب ربط عامل واحد على الأقل بكل محطة إنتاج.",
          400
        );
      }
      const cleanLead = validWorkerIds.has(st.leadWorkerId)
        ? st.leadWorkerId
        : cleanWorkers[0]!;
      if (!cleanWorkers.includes(cleanLead)) {
        cleanWorkers.unshift(cleanLead);
      }

      const updatedStation: StationConfiguration = {
        ...prev,
        expectedDurationMinutes: Math.round(st.expectedDurationMinutes),
        expectedDurationMs: Math.round(st.expectedDurationMinutes) * 60_000,
        staleThresholdOverrideHours:
          st.staleThresholdOverrideHours === null
            ? null
            : Math.round(st.staleThresholdOverrideHours),
        staleThresholdOverrideMs:
          st.staleThresholdOverrideHours === null
            ? null
            : Math.round(st.staleThresholdOverrideHours) * 3_600_000,
        responsibleTeamAr: st.responsibleTeamAr.trim() || prev.responsibleTeamAr,
        leadWorkerId: cleanLead,
        assignedWorkerIds: cleanWorkers,
        shiftLabelAr: st.shiftLabelAr.trim() || prev.shiftLabelAr,
        lastModifiedBy: roleMeta.actorName,
        lastModifiedAt: nowIso,
      };
      draft.stationConfigurations[idx] = updatedStation;

      const workerName = (id: string) =>
        DEMO_FACTORY_WORKERS.find((w) => w.workerId === id)?.fullName ?? id;
      const staffChanged =
        prev.leadWorkerId !== updatedStation.leadWorkerId ||
        JSON.stringify([...prev.assignedWorkerIds].sort()) !==
          JSON.stringify([...updatedStation.assignedWorkerIds].sort());

      await persistDraftBumpRevision(draft, {
        entityType: staffChanged && prev.expectedDurationMinutes === updatedStation.expectedDurationMinutes
          ? "WORKER_ASSIGNMENT"
          : "STATION",
        entityId: updatedStation.stationId,
        entityCode: updatedStation.stationCode,
        action: staffChanged
          ? "STATION_STAFF_AND_SETTINGS_UPDATED"
          : "STATION_DURATION_UPDATED",
        previousValueAr: `${prev.expectedDurationMinutes} د · المسؤول: ${workerName(prev.leadWorkerId)} (${prev.assignedWorkerIds.length} عمال) · ركود: ${prev.staleThresholdOverrideHours ?? "عام"}`,
        nextValueAr: `${updatedStation.expectedDurationMinutes} د · المسؤول: ${workerName(updatedStation.leadWorkerId)} (${updatedStation.assignedWorkerIds.length} عمال) · ركود: ${updatedStation.staleThresholdOverrideHours ?? "عام"}`,
        reasonAr:
          payload.reasonAr?.trim() ||
          "تحديث إعدادات المحطة داخل المسودة (لا يغير العمليات التاريخية أو الجارية)",
      });

      return {
        ok: true,
        messageAr: `تم حفظ إعدادات محطة «${updatedStation.stationNameAr}» في المسودة (دون تغيير العمليات التاريخية).`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "REORDER_STATIONS": {
      assertRolePermission(role, "canEditStationsAndQuality", "إعادة ترتيب المحطات");
      const beforeSeq = [...draft.stationConfigurations]
        .sort((a, b) => a.sequence - b.sequence)
        .map((s) => s.stationNameAr)
        .join(" ← ");
      draft.stationConfigurations = reorderStationConfigurations(
        draft.stationConfigurations,
        payload.fromIndex,
        payload.toIndex,
        roleMeta.actorName,
        nowIso
      );
      const afterSeq = [...draft.stationConfigurations]
        .sort((a, b) => a.sequence - b.sequence)
        .map((s) => s.stationNameAr)
        .join(" ← ");

      await persistDraftBumpRevision(draft, {
        entityType: "STATION",
        entityId: "STATION_SEQUENCE",
        entityCode: "ROUTING_5",
        action: "STATIONS_REORDERED",
        previousValueAr: beforeSeq,
        nextValueAr: afterSeq,
        reasonAr:
          payload.reasonAr?.trim() ||
          "تجربة تعديل ترتيب المحطات في المسودة (يخضع للتحقق من التبعيات قبل النشر)",
      });

      return {
        ok: true,
        messageAr:
          "تم تحديث ترتيب المحطات داخل المسودة. سيمنع النظام النشر تلقائياً إذا خالف الترتيب تبعيات المصنع.",
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "UPDATE_STALE_POLICY": {
      assertRolePermission(role, "canEditStationsAndQuality", "تعديل سياسة الركود");
      const sp = payload.stalePolicy;
      if (!Number.isFinite(sp.globalThresholdHours) || sp.globalThresholdHours < 1 || sp.globalThresholdHours > 72) {
        throw new RulesStudioServiceError(
          "حد الركود العام يجب أن يكون بين 1 و 72 ساعة.",
          400
        );
      }
      const prevHours = draft.stalePolicy.globalThresholdHours;
      draft.stalePolicy = {
        ...draft.stalePolicy,
        globalThresholdHours: Math.round(sp.globalThresholdHours),
        appliesToLocations: sp.appliesToLocations,
        locationOverridesHours: sp.locationOverridesHours,
        lastModifiedBy: roleMeta.actorName,
        lastModifiedAt: nowIso,
      };

      await persistDraftBumpRevision(draft, {
        entityType: "STALE_POLICY",
        entityId: "STALE_POLICY",
        entityCode: "STALE_POLICY",
        action: "STALE_THRESHOLD_UPDATED",
        previousValueAr: `${prevHours} ساعات دون مسح`,
        nextValueAr: `${draft.stalePolicy.globalThresholdHours} ساعات دون مسح (مسودة غير منشورة)`,
        reasonAr:
          payload.reasonAr?.trim() ||
          "تعديل حد الركود العام في المسودة — لا يغير وقت آخر مسح ولا ينشر تلقائياً",
      });

      return {
        ok: true,
        messageAr: `تم تحديث حد الركود إلى ${draft.stalePolicy.globalThresholdHours} ساعات في المسودة (لن يسري حتى النشر ولا يغيّر أوقات المسح).`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "UPSERT_DEFECT_REASON": {
      assertRolePermission(role, "canEditStationsAndQuality", "تحرير سبب رفض جودة");
      const dr = payload.defectReason;
      const codeUpper = dr.reasonCode.trim().toUpperCase();
      if (!codeUpper || !dr.nameAr.trim()) {
        throw new RulesStudioServiceError("رمز سبب الرفض واسمه العربي مطلوبان.", 400);
      }
      const dup = draft.defectReasons.find(
        (item) =>
          item.reasonId !== dr.reasonId && item.reasonCode.toUpperCase() === codeUpper
      );
      if (dup) {
        throw new RulesStudioServiceError(`رمز سبب الجودة «${codeUpper}» مكرر.`, 409);
      }
      const idx = draft.defectReasons.findIndex((item) => item.reasonId === dr.reasonId);
      const prev = idx >= 0 ? draft.defectReasons[idx] : null;
      const cleanReason: QualityDefectReasonConfig = {
        ...dr,
        reasonCode: codeUpper,
        nameAr: dr.nameAr.trim(),
        descriptionAr: dr.descriptionAr.trim(),
        historicallyUsedCount: prev?.historicallyUsedCount ?? dr.historicallyUsedCount ?? 0,
        lastModifiedBy: roleMeta.actorName,
        lastModifiedAt: nowIso,
      };
      if (idx >= 0) draft.defectReasons[idx] = cleanReason;
      else draft.defectReasons.push(cleanReason);

      await persistDraftBumpRevision(draft, {
        entityType: "DEFECT_REASON",
        entityId: cleanReason.reasonId,
        entityCode: cleanReason.reasonCode,
        action: prev ? "DEFECT_REASON_UPDATED" : "DEFECT_REASON_CREATED",
        previousValueAr: prev
          ? `المسؤولة: ${STATION_CODE_TO_NAME_AR[prev.suggestedResponsibleStationCode]} | العودة: ${STATION_CODE_TO_NAME_AR[prev.suggestedReworkStartStationCode]}`
          : null,
        nextValueAr: `المسؤولة: ${STATION_CODE_TO_NAME_AR[cleanReason.suggestedResponsibleStationCode]} | العودة: ${STATION_CODE_TO_NAME_AR[cleanReason.suggestedReworkStartStationCode]}`,
        reasonAr:
          payload.reasonAr?.trim() ||
          "تحديث سبب رفض الجودة في المسودة (لا يغير تقارير الفحص السابقة)",
      });

      return {
        ok: true,
        messageAr: `تم حفظ سبب رفض الجودة «${cleanReason.nameAr}» في المسودة (دون تعديل نتائج الفحص السابقة).`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "TOGGLE_DEFECT_REASON_STATUS": {
      assertRolePermission(role, "canEditStationsAndQuality", "تغيير حالة سبب جودة");
      const target = draft.defectReasons.find((r) => r.reasonId === payload.reasonId);
      if (!target) {
        throw new RulesStudioServiceError("سبب الجودة غير موجود.", 404);
      }
      const prevSt = target.activeStatus;
      target.activeStatus = payload.activeStatus;
      target.lastModifiedBy = roleMeta.actorName;
      target.lastModifiedAt = nowIso;

      await persistDraftBumpRevision(draft, {
        entityType: "DEFECT_REASON",
        entityId: target.reasonId,
        entityCode: target.reasonCode,
        action:
          payload.activeStatus === "ACTIVE"
            ? "DEFECT_REASON_ENABLED"
            : "DEFECT_REASON_DISABLED",
        previousValueAr: prevSt === "ACTIVE" ? "نشط" : "معطّل",
        nextValueAr: payload.activeStatus === "ACTIVE" ? "نشط" : "معطّل (محفوظ تاريخياً)",
        reasonAr: payload.reasonAr?.trim() || "تحديث حالة سبب رفض الجودة في المسودة",
      });

      return {
        ok: true,
        messageAr: `تم تحديث حالة سبب الجودة «${target.nameAr}» في المسودة.`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "UPSERT_TEST_CASE": {
      assertRolePermission(role, "canEditTestCases", "حفظ حالة اختبار");
      const tc = payload.testCase;
      const idClean = tc.testId.trim().toUpperCase();
      if (!idClean || !tc.nameAr.trim()) {
        throw new RulesStudioServiceError("معرّف حالة الاختبار واسمها مطلوبان.", 400);
      }
      const idx = testCases.findIndex((item) => item.testId === idClean);
      const cleanTc: RuleTestCase = {
        ...tc,
        testId: idClean,
        nameAr: tc.nameAr.trim(),
        descriptionAr: tc.descriptionAr.trim(),
        createdBy: idx >= 0 ? testCases[idx]!.createdBy : roleMeta.actorName,
        updatedAt: nowIso,
      };
      if (idx >= 0) testCases[idx] = cleanTc;
      else testCases.push(cleanTc);

      const nextRev = state.draftRevision + 1;
      await prisma.$transaction(async (tx) => {
        await tx.rulesStudioState.update({
          where: { id: "singleton" },
          data: {
            testCasesJson: testCases as unknown as Prisma.InputJsonValue,
            draftRevision: nextRev,
            draftUpdatedAt: now,
            draftUpdatedBy: roleMeta.actorName,
          },
        });
        await tx.rulesStudioAuditEvent.create({
          data: {
            eventId: makeEventId(),
            entityType: "TEST_CASE",
            entityId: cleanTc.testId,
            entityCode: cleanTc.testId,
            action: idx >= 0 ? "TEST_CASE_UPDATED" : "TEST_CASE_CREATED",
            previousValueAr: idx >= 0 ? testCases[idx]!.nameAr : null,
            nextValueAr: `${cleanTc.nameAr} (${cleanTc.requiredForPublish ? "إلزامي للنشر" : "اختياري"})`,
            reasonAr: "تحديث مجموعة حالات اختبار القواعد",
            versionOrDraftRef: `${state.activeDraftCode} (#${nextRev})`,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: role,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
            occurredAt: now,
          },
        });
      });

      return {
        ok: true,
        messageAr: `تم حفظ حالة الاختبار «${cleanTc.testId}». أعد تشغيل جميع الاختبارات للتحقق.`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "DELETE_TEST_CASE": {
      assertRolePermission(role, "canEditTestCases", "حذف حالة اختبار");
      const idx = testCases.findIndex((t) => t.testId === payload.testId);
      if (idx < 0) {
        throw new RulesStudioServiceError("حالة الاختبار غير موجودة.", 404);
      }
      const removed = testCases[idx]!;
      testCases.splice(idx, 1);

      const nextRev = state.draftRevision + 1;
      await prisma.$transaction(async (tx) => {
        await tx.rulesStudioState.update({
          where: { id: "singleton" },
          data: {
            testCasesJson: testCases as unknown as Prisma.InputJsonValue,
            draftRevision: nextRev,
            draftUpdatedAt: now,
            draftUpdatedBy: roleMeta.actorName,
          },
        });
        await tx.rulesStudioAuditEvent.create({
          data: {
            eventId: makeEventId(),
            entityType: "TEST_CASE",
            entityId: removed.testId,
            entityCode: removed.testId,
            action: "TEST_CASE_DELETED",
            previousValueAr: removed.nameAr,
            nextValueAr: "محذوفة",
            reasonAr: "حذف حالة اختبار من المجموعة",
            versionOrDraftRef: `${state.activeDraftCode} (#${nextRev})`,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: role,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
            occurredAt: now,
          },
        });
      });

      return {
        ok: true,
        messageAr: `تم حذف حالة الاختبار «${removed.testId}».`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "RUN_TEST_CASES": {
      assertRolePermission(role, "canRunSandboxAndTests", "تشغيل اختبارات القواعد");
      const targetSnapshot = payload.target === "published" ? published : draft;

      if (payload.singleTestId) {
        const tc = testCases.find((t) => t.testId === payload.singleTestId);
        if (!tc) {
          throw new RulesStudioServiceError("حالة الاختبار غير موجودة.", 404);
        }
        const singleRes = executeSingleTestCase(tc, targetSnapshot, catalogRef);
        const singleRun: RuleTestRun = {
          runId: `TRUN-1-${Date.now().toString(36).toUpperCase()}`,
          ruleDraftRevision: state.draftRevision,
          targetVersionCode: targetSnapshot.versionCode,
          executedAt: nowIso,
          executedBy: roleMeta.actorName,
          totalCount: 1,
          passedCount: singleRes.status === "PASSED" ? 1 : 0,
          failedCount: singleRes.status === "FAILED" ? 1 : 0,
          errorCount: singleRes.status === "ERROR" ? 1 : 0,
          mandatoryTotalCount: tc.requiredForPublish ? 1 : 0,
          mandatoryFailedCount: tc.requiredForPublish && singleRes.status !== "PASSED" ? 1 : 0,
          results: [singleRes],
        };
        return {
          ok: true,
          testRun: singleRun,
          messageAr:
            singleRes.status === "PASSED"
              ? `نجح الاختبار «${tc.testId}» على ${targetSnapshot.versionCode}.`
              : `فشل الاختبار «${tc.testId}»: ${singleRes.failureReasonsAr[0] ?? "تباين بين المتوقع والفعلي"}.`,
          workspace: await getRulesStudioWorkspace(role),
        };
      }

      const fullRun = runRuleTestCases({
        testCases,
        snapshot: targetSnapshot,
        draftRevision: state.draftRevision,
        catalogRef,
        executedBy: roleMeta.actorName,
        executedAt: nowIso,
      });

      if (payload.target !== "published") {
        const nextHistory = [fullRun, ...testRunHistory].slice(0, 15);
        await prisma.$transaction(async (tx) => {
          await tx.rulesStudioState.update({
            where: { id: "singleton" },
            data: {
              lastTestRunJson: fullRun as unknown as Prisma.InputJsonValue,
              testRunHistoryJson: nextHistory as unknown as Prisma.InputJsonValue,
            },
          });
          await tx.rulesStudioAuditEvent.create({
            data: {
              eventId: makeEventId(),
              entityType: "TEST_RUN",
              entityId: fullRun.runId,
              entityCode: "TEST-SUITE",
              action: "TESTS_EXECUTED",
              previousValueAr: lastTestRun
                ? `${lastTestRun.passedCount}/${lastTestRun.totalCount} (مراجعة #${lastTestRun.ruleDraftRevision})`
                : null,
              nextValueAr: `نجح ${fullRun.passedCount}/${fullRun.totalCount} · فشل ${fullRun.failedCount} (إلزامي فاشل: ${fullRun.mandatoryFailedCount})`,
              reasonAr: `تشغيل جميع حالات الاختبار على ${state.activeDraftCode} (#${state.draftRevision})`,
              versionOrDraftRef: `${state.activeDraftCode} (#${state.draftRevision})`,
              actorId: roleMeta.actorId,
              actorName: roleMeta.actorName,
              actorRole: role,
              detailsJson: {
                runId: fullRun.runId,
                passedCount: fullRun.passedCount,
                failedCount: fullRun.failedCount,
                mandatoryFailedCount: fullRun.mandatoryFailedCount,
              } as unknown as Prisma.InputJsonValue,
              source: "LIVE",
              occurredAt: now,
            },
          });
        });
      }

      return {
        ok: true,
        testRun: fullRun,
        messageAr:
          fullRun.failedCount === 0
            ? `اجتازت جميع الاختبارات بنجاح (${fullRun.passedCount}/${fullRun.totalCount}) للمراجعة الحالية #${state.draftRevision}.`
            : `اكتمل التشغيل: نجح ${fullRun.passedCount} وفشل ${fullRun.failedCount} (الإلزامي الفاشل: ${fullRun.mandatoryFailedCount} — يمنع النشر حتى المعالجة).`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "PUBLISH_DRAFT": {
      assertRolePermission(role, "canPublishVersion", "نشر إصدار قواعد جديد");

      // Idempotency guard preventing duplicate publication
      if (
        payload.idempotencyKey &&
        state.lastPublishIdempotencyKey === payload.idempotencyKey
      ) {
        return {
          ok: true,
          publishedVersionCode: state.currentPublishedVersion,
          messageAr: `تم تنفيذ النشر مسبقاً للإصدار ${state.currentPublishedVersion} (حماية منع التكرار).`,
          workspace: await getRulesStudioWorkspace(role),
        };
      }

      // STRICT SERVER-SIDE 8-POINT PUBLISH GATE!
      const gate = evaluatePublishGate({
        publishedSnapshot: published,
        draftSnapshot: draft,
        draftRevision: state.draftRevision,
        lastTestRun,
        testCases,
        catalogRef,
        role,
      });

      if (!gate.canPublish) {
        throw new RulesStudioServiceError(
          `تعذر نشر المسودة: ${gate.blockingReasonsAr[0] ?? "توجد شروط نشر غير مستوفاة."}`,
          422,
          "PUBLISH_GATE_BLOCKED",
          { publishGate: gate }
        );
      }

      const diff = computeRulesStudioDiff(published, draft, catalogRef);
      const issues = detectRuleConflictsAndValidationErrors(draft, catalogRef);
      const newVerCode = nextVersionCode(state.currentPublishedVersion);
      const newDraftCodeStr = nextDraftCode(newVerCode);

      const publishedCopy: RulesStudioSnapshotPayload = {
        ...structuredClone(draft),
        versionCode: newVerCode,
        linkedCatalogVersion: catalogRef.catalogVersion,
        rules: draft.rules.map((r) => ({
          ...structuredClone(r),
          version: newVerCode,
          historicallyPublished: true,
        })),
      };

      const nextFreshDraft: RulesStudioSnapshotPayload = {
        ...structuredClone(publishedCopy),
        versionCode: newDraftCodeStr,
      };

      await prisma.$transaction(async (tx) => {
        // Mark previous version SUPERSEDED (never overwrite historical snapshots!)
        await tx.rulesStudioVersion.updateMany({
          where: { status: "PUBLISHED" },
          data: { status: "SUPERSEDED" },
        });

        await tx.rulesStudioVersion.create({
          data: {
            versionCode: newVerCode,
            previousVersionCode: state.currentPublishedVersion,
            linkedCatalogVersion: catalogRef.catalogVersion,
            status: "PUBLISHED",
            summaryAr:
              payload.summaryAr.trim() ||
              `نشر الإصدار ${newVerCode} متضمناً ${diff.totalChanges} تعديلاً بعد اجتياز الاختبارات الإلزامية.`,
            changedItemsCount: diff.totalChanges,
            diffSummaryJson: diff as unknown as Prisma.InputJsonValue,
            snapshotJson: publishedCopy as unknown as Prisma.InputJsonValue,
            validationSummaryJson: {
              blockingIssuesCount: issues.filter((i) => i.severity === "BLOCKING").length,
              warningIssuesCount: issues.filter((i) => i.severity === "WARNING").length,
              conflictsCount: issues.length,
            } as unknown as Prisma.InputJsonValue,
            testRunReferenceJson: lastTestRun
              ? ({
                  runId: lastTestRun.runId,
                  executedAt: lastTestRun.executedAt,
                  passedCount: lastTestRun.passedCount,
                  totalCount: lastTestRun.totalCount,
                  mandatoryFailedCount: lastTestRun.mandatoryFailedCount,
                } as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            publishedBy: roleMeta.actorName,
            publishedByRole: role,
            publishedAt: now,
            idempotencyKey: payload.idempotencyKey ?? null,
            source: "LIVE",
          },
        });

        await tx.rulesStudioState.update({
          where: { id: "singleton" },
          data: {
            currentPublishedVersion: newVerCode,
            activeDraftCode: newDraftCodeStr,
            draftRevision: 1,
            publishedSnapshotJson: publishedCopy as unknown as Prisma.InputJsonValue,
            draftSnapshotJson: nextFreshDraft as unknown as Prisma.InputJsonValue,
            lastTestRunJson: lastTestRun
              ? ({
                  ...lastTestRun,
                  ruleDraftRevision: 1,
                  targetVersionCode: newDraftCodeStr,
                } as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            draftUpdatedAt: now,
            draftUpdatedBy: roleMeta.actorName,
            lastPublishIdempotencyKey: payload.idempotencyKey ?? newVerCode,
            // approvedOrderSnapshotsJson & historicalOperationsJson remain STRICTLY UNTOUCHED!
          },
        });

        await tx.rulesStudioAuditEvent.create({
          data: {
            eventId: makeEventId(),
            idempotencyKey: payload.idempotencyKey
              ? `RUL-PUB-${payload.idempotencyKey}`
              : null,
            entityType: "VERSION",
            entityId: newVerCode,
            entityCode: newVerCode,
            action: "VERSION_PUBLISHED",
            previousValueAr: state.currentPublishedVersion,
            nextValueAr: `${newVerCode} (${diff.totalChanges} تعديلاً معتمداً | اختبارات ${lastTestRun?.passedCount ?? 0}/${lastTestRun?.totalCount ?? 0})`,
            reasonAr:
              payload.summaryAr.trim() ||
              `اعتماد ونشر الإصدار ${newVerCode} للطلبات والعمليات المستقبلية فقط`,
            versionOrDraftRef: newVerCode,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: role,
            detailsJson: {
              previousVersion: state.currentPublishedVersion,
              changedItemsCount: diff.totalChanges,
              linkedCatalogVersion: catalogRef.catalogVersion,
              testRunId: lastTestRun?.runId ?? null,
            } as unknown as Prisma.InputJsonValue,
            source: "LIVE",
            occurredAt: now,
          },
        });

        // Forward-Only Soft Sync to Screen 10/11 (ProductionBoardConfig) & Screen 13 (DelayCenterConfig)
        // STRICT INVARIANT: NEVER moves existing doors, NEVER modifies lastScanAt, NEVER alters past incidents!
        const referenceDurations: Record<ProductionStationCode, number> = {
          CLADDING: 25,
          CUTTING: 12,
          AUTO_LINE: 18,
          FRAMES: 22,
          PACKAGING: 10,
        };

        for (const st of publishedCopy.stationConfigurations) {
          const code = st.stationCode as ProductionStationCode;
          if (!PRODUCTION_STATIONS_ORDER.includes(code)) continue;
          referenceDurations[code] = st.expectedDurationMinutes;
        }

        await tx.productionBoardConfig.updateMany({
          where: { id: "singleton" },
          data: {
            referenceDurationsJson:
              referenceDurations as unknown as Prisma.InputJsonValue,
          },
        });

        await tx.delayCenterConfig.updateMany({
          where: { id: "singleton" },
          data: {
            staleThresholdHours: publishedCopy.stalePolicy.globalThresholdHours,
            stationExpectedDurationsJson:
              referenceDurations as unknown as Prisma.InputJsonValue,
          },
        });

        await tx.factoryActivityLog.create({
          data: {
            eventType: "RULES_VERSION_PUBLISHED",
            titleAr: `نشر إصدار القواعد والمحطات ${newVerCode}`,
            descriptionAr: `${roleMeta.actorName} نشر ${newVerCode} (${diff.totalChanges} تعديلاً) بعد نجاح الاختبارات الإلزامية، مع حفظ الطلبات المعتمدة السابقة (ORD-2026-0042) دون تغيير.`,
            actorName: roleMeta.actorName,
            actorRole: role,
          },
        });
      });

      return {
        ok: true,
        publishedVersionCode: newVerCode,
        messageAr: `تم نشر الإصدار «${newVerCode}» بنجاح (${diff.totalChanges} تعديلاً) ومزامنة السياسات المستقبلية مع حفظ الإصدار السابق «${state.currentPublishedVersion}» وجميع الطلبات المعتمدة.`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "CREATE_DRAFT_FROM_VERSION": {
      assertRolePermission(role, "canEditDraftRules", "إنشاء مسودة من إصدار تاريخي");
      const ver = await prisma.rulesStudioVersion.findUnique({
        where: { versionCode: payload.sourceVersionCode },
      });
      if (!ver) {
        throw new RulesStudioServiceError(
          `الإصدار (${payload.sourceVersionCode}) غير موجود.`,
          404
        );
      }
      const restored: RulesStudioSnapshotPayload = {
        ...structuredClone(ver.snapshotJson as unknown as RulesStudioSnapshotPayload),
        versionCode: state.activeDraftCode,
      };
      await persistDraftBumpRevision(restored, {
        entityType: "DRAFT",
        entityId: state.activeDraftCode,
        entityCode: payload.sourceVersionCode,
        action: "DRAFT_BRANCHED_FROM_VERSION",
        previousValueAr: state.activeDraftCode,
        nextValueAr: `مسودة مشتقة من ${payload.sourceVersionCode} (الإصدار المنشور ${state.currentPublishedVersion} لم يتغير)`,
        reasonAr:
          payload.reasonAr?.trim() ||
          `إنشاء مسودة مراجعة من الإصدار التاريخي ${payload.sourceVersionCode}`,
      });

      return {
        ok: true,
        messageAr: `تم إنشاء مسودة من الإصدار التاريخي «${payload.sourceVersionCode}» دون المساس بالإصدار المنشور الحالي.`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "DISCARD_DRAFT_CHANGES": {
      assertRolePermission(role, "canEditDraftRules", "إلغاء تعديلات المسودة");
      const resetDraft: RulesStudioSnapshotPayload = {
        ...structuredClone(published),
        versionCode: state.activeDraftCode,
      };
      await persistDraftBumpRevision(resetDraft, {
        entityType: "DRAFT",
        entityId: state.activeDraftCode,
        entityCode: state.activeDraftCode,
        action: "DRAFT_DISCARDED",
        previousValueAr: "مسودة معدلة",
        nextValueAr: `مطابقة للإصدار المنشور ${state.currentPublishedVersion}`,
        reasonAr: payload.reasonAr?.trim() || "إلغاء التعديلات غير المنشورة",
      });

      return {
        ok: true,
        messageAr: `تمت إعادة ضبط المسودة لتطابق الإصدار المنشور (${state.currentPublishedVersion}).`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }

    case "APPLY_IMPORTED_RULES": {
      assertRolePermission(role, "canImportExport", "استيراد القواعد والإعدادات JSON");
      assertRolePermission(role, "canEditDraftRules", "تطبيق استيراد JSON على المسودة");
      if (!payload.confirmOverwriteDraft) {
        throw new RulesStudioServiceError(
          "يجب تأكيد استبدال المسودة بعد مراجعة الفروقات والتعارضات.",
          400
        );
      }
      const preview = validateRulesImportJson(
        payload.rawJsonText,
        published,
        draft,
        catalogRef
      );
      if (!preview.valid || !preview.normalizedDraftSnapshot) {
        throw new RulesStudioServiceError(
          `تعذر الاستيراد لوجود أخطاء تحقق: ${preview.errors[0] ?? "بنية JSON غير صالحة"}`,
          422,
          "IMPORT_VALIDATION_FAILED",
          { errors: preview.errors }
        );
      }

      const nextRev = state.draftRevision + 1;
      const importedDraft = preview.normalizedDraftSnapshot;
      const importedTests =
        preview.normalizedTestCases && preview.normalizedTestCases.length > 0
          ? preview.normalizedTestCases
          : testCases;

      await prisma.$transaction(async (tx) => {
        await tx.rulesStudioState.update({
          where: { id: "singleton" },
          data: {
            draftSnapshotJson: importedDraft as unknown as Prisma.InputJsonValue,
            testCasesJson: importedTests as unknown as Prisma.InputJsonValue,
            draftRevision: nextRev,
            draftUpdatedAt: now,
            draftUpdatedBy: roleMeta.actorName,
          },
        });
        await tx.rulesStudioAuditEvent.create({
          data: {
            eventId: makeEventId(),
            entityType: "IMPORT",
            entityId: state.activeDraftCode,
            entityCode: preview.sourceVersion ?? "JSON-IMPORT",
            action: "JSON_IMPORTED_TO_DRAFT",
            previousValueAr: `${draft.rules.length} قاعدة / ${testCases.length} اختبار`,
            nextValueAr: `${importedDraft.rules.length} قاعدة / ${importedTests.length} اختبار (داخل المسودة دون تكرار أو مساس بالمنشور)`,
            reasonAr: "استيراد ملف القواعد والإعدادات JSON بعد التحقق والتأكيد",
            versionOrDraftRef: `${state.activeDraftCode} (#${nextRev})`,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: role,
            detailsJson: Prisma.JsonNull,
            source: "IMPORTED_JSON",
            occurredAt: now,
          },
        });
      });

      return {
        ok: true,
        messageAr: `تم استيراد ${importedDraft.rules.length} قاعدة و${importedTests.length} حالة اختبار إلى المسودة بنجاح دون تكرار أو استبدال المنشور.`,
        workspace: await getRulesStudioWorkspace(role),
      };
    }
  }
}
