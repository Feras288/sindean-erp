import { describe, expect, it } from "vitest";
import {
  AUDIT_CONFLICT_MESSAGE_AR,
  AUDIT_PARTIAL_SNAPSHOT_NOTICE_AR,
  AUDIT_REDACTED_VALUE_AR,
} from "../config";
import {
  applyRoleAuditProjection,
  buildAuditEventDiffView,
  buildReadOnlyCsvExport,
  buildReadOnlyJsonExport,
  computeAuditSummaryMetrics,
  computeRecordLagSeconds,
  computeSemanticDiff,
  detectProhibitedSecretsInObject,
  extractCorrelationChain,
  extractEntityHistory,
  filterAuditEvents,
  formatRiyadhAuditDateTime,
  resolveAuditPeriodWindow,
  sanitizeAndRedactAuditValue,
  sortAuditEventsChronologically,
  validateAuditImportJson,
} from "../engine";
import {
  AUDIT_SCHEMA_VERSION,
  type AuditEventDto,
  type AuditFilterState,
} from "../types";

const REF_NOW = "2026-11-25T09:00:00.000Z";

function makeEvent(overrides: Partial<AuditEventDto>): AuditEventDto {
  return {
    eventId: "AUD-TEST-001",
    sequenceNo: 1,
    eventType: "catalog.price_updated",
    eventCategory: "CATALOG_RULES",
    operationGroup: "UPDATE",
    eventStatus: "SUCCESS",
    occurredAt: "2026-11-24T08:00:00.000Z",
    recordedAt: "2026-11-24T08:00:00.000Z",
    actorId: "USR-MGR-ABDELKARIM",
    actorDisplayNameSnapshot: "م. عبدالكريم السديري",
    actorRoleSnapshot: "factory_manager",
    actorRoleLabelArSnapshot: "مدير المصنع",
    actorScopeSnapshot: null,
    entityType: "MODEL",
    entityId: "FLAT",
    entityDisplayLabel: "موديل باب سادة (FLAT)",
    relatedOrderId: null,
    operation: "تعديل سعر موديل",
    summary: "تم تعديل السعر الأساسي لموديل FLAT.",
    reason: null,
    sourceModule: "16-catalog",
    sourceEventId: "AUD-TEST-001",
    correlationId: null,
    causationEventId: null,
    before: { basePriceSar: 850, modelCode: "FLAT" },
    after: { basePriceSar: 950, modelCode: "FLAT" },
    changes: [],
    metadata: null,
    hasFullSnapshot: true,
    isSimulation: false,
    isSecuritySensitive: false,
    schemaVersion: AUDIT_SCHEMA_VERSION,
    recordOrigin: "SEEDED",
    ...overrides,
  };
}

describe("Screen 23 — Audit Semantic Diff, Security, Filtering & Traceability Engine", () => {
  it("formats Riyadh timestamps accurately to seconds including exact Section 7 reference date", () => {
    expect(formatRiyadhAuditDateTime("2026-11-20T10:34:18+03:00")).toBe(
      "20 نوفمبر 2026، 10:34:18 ص"
    );
    expect(
      computeRecordLagSeconds(
        "2026-11-20T10:32:05+03:00",
        "2026-11-20T10:32:08+03:00"
      )
    ).toBe(3);
    expect(
      computeRecordLagSeconds(
        "2026-11-20T10:32:05+03:00",
        "2026-11-20T10:32:05+03:00"
      )
    ).toBeNull();
  });

  it("ignores JSON property ordering and order-insensitive set reordering, while detecting station route order changes", () => {
    // 1. Property order invariance
    const propOrderDiff = computeSemanticDiff(
      { a: 1, b: "hello", permissions: ["عرض", "تعديل"] },
      { b: "hello", permissions: ["تعديل", "عرض"], a: 1 }
    );
    expect(propOrderDiff.changedFields).toHaveLength(0);
    expect(propOrderDiff.unchangedFields).toHaveLength(3);

    // 2. Order-sensitive station route MUST detect sequence change
    const routeDiff = computeSemanticDiff(
      { stationRoute: ["القص", "الخط الآلي", "الحلوق والبراويز", "التغليف"] },
      {
        stationRoute: [
          "التلبيس",
          "القص",
          "الخط الآلي",
          "الحلوق والبراويز",
          "التغليف",
        ],
      }
    );
    expect(routeDiff.changedFields).toHaveLength(1);
    expect(routeDiff.changedFields[0]?.valueType).toBe("station_route");

    // 3. Permissions set detects strictly added & removed items
    const permDiff = computeSemanticDiff(
      { permissions: ["عرض الطلبات", "طباعة مبدئية"] },
      { permissions: ["عرض الطلبات", "اعتماد مراجعة"] }
    );
    expect(permDiff.changedFields).toHaveLength(1);
    expect(permDiff.changedFields[0]?.addedItems).toEqual(["اعتماد مراجعة"]);
    expect(permDiff.changedFields[0]?.removedItems).toEqual(["طباعة مبدئية"]);
  });

  it("unpacks composite door dimensions to highlight ONLY the changed dimension and supports BOM ID-keyed comparison", () => {
    const dimDiff = computeSemanticDiff(
      { dimensions: { widthMm: 900, heightMm: 2100 } },
      { dimensions: { widthMm: 950, heightMm: 2100 } }
    );
    expect(dimDiff.changedFields).toHaveLength(1);
    expect(dimDiff.changedFields[0]?.fieldLabel).toBe("العرض");
    expect(dimDiff.changedFields[0]?.beforeValue).toBe(900);
    expect(dimDiff.changedFields[0]?.afterValue).toBe(950);
    expect(dimDiff.changedFields[0]?.unit).toBe("مم");
    expect(dimDiff.unchangedFields).toHaveLength(1);
    expect(dimDiff.unchangedFields[0]?.fieldLabel).toBe("الارتفاع");

    const bomDiff = computeSemanticDiff(
      {
        bomMaterials: [
          {
            materialCode: "MAT-1",
            materialNameAr: "لوح WPC",
            quantity: 10,
            unit: "قطعة",
          },
          {
            materialCode: "MAT-2",
            materialNameAr: "قفل",
            quantity: 10,
            unit: "قطعة",
          },
        ],
      },
      {
        bomMaterials: [
          {
            materialCode: "MAT-1",
            materialNameAr: "لوح WPC",
            quantity: 12,
            unit: "قطعة",
          },
          {
            materialCode: "MAT-2",
            materialNameAr: "قفل",
            quantity: 10,
            unit: "قطعة",
          },
        ],
      }
    );
    expect(bomDiff.changedFields).toHaveLength(1);
    expect(bomDiff.changedFields[0]?.bomDiffRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          materialCode: "MAT-1",
          beforeQty: 10,
          afterQty: 12,
          changeType: "MODIFIED",
        }),
        expect.objectContaining({
          materialCode: "MAT-2",
          changeType: "UNCHANGED",
        }),
      ])
    );
  });

  it("respects showUnchanged toggle and never fabricates missing fields on partial snapshots", () => {
    const fullEv = makeEvent({ hasFullSnapshot: true });
    const changedOnly = buildAuditEventDiffView(fullEv, false);
    expect(changedOnly.displayedFields).toHaveLength(1);
    expect(changedOnly.displayedFields[0]?.fieldPath).toBe("basePriceSar");

    const withUnchanged = buildAuditEventDiffView(fullEv, true);
    expect(withUnchanged.displayedFields).toHaveLength(2);
    expect(withUnchanged.partialSnapshotOnly).toBe(false);

    const partialEv = makeEvent({
      hasFullSnapshot: false,
      before: { basePriceSar: 850 },
      after: { basePriceSar: 950 },
    });
    const partialView = buildAuditEventDiffView(partialEv, true);
    expect(partialView.partialSnapshotOnly).toBe(true);
    expect(partialView.partialSnapshotNoticeAr).toBe(
      AUDIT_PARTIAL_SNAPSHOT_NOTICE_AR
    );
    expect(partialView.displayedFields).toHaveLength(1);
  });

  it("sanitizes and redacts all sensitive credentials, tokens, and API secrets", () => {
    const sanitized = sanitizeAndRedactAuditValue({
      tempPassword: "SecretPassword#1",
      resetToken: "rst_1234567890",
      apiKey: "sk_live_abcdef1234567890",
      trackingToken: "trk_live_secret_token",
      safeField: "قيمة آمنة",
    }) as Record<string, unknown>;

    expect(sanitized.tempPassword).toBe(AUDIT_REDACTED_VALUE_AR);
    expect(sanitized.resetToken).toBe(AUDIT_REDACTED_VALUE_AR);
    expect(sanitized.apiKey).toBe(AUDIT_REDACTED_VALUE_AR);
    expect(sanitized.trackingToken).toBe(AUDIT_REDACTED_VALUE_AR);
    expect(sanitized.safeField).toBe("قيمة آمنة");

    const secretHits = detectProhibitedSecretsInObject({
      after: { password: "rawPassword!" },
    });
    expect(secretHits).toContain("after.password");

    // Already redacted values pass clean
    const cleanHits = detectProhibitedSecretsInObject({
      after: { password: AUDIT_REDACTED_VALUE_AR },
    });
    expect(cleanHits).toHaveLength(0);
  });

  it("derives summary KPIs strictly from active filtered records without counting rejected or simulated actions as successful changes", () => {
    const list: AuditEventDto[] = [
      makeEvent({
        eventId: "E1",
        sequenceNo: 1,
        eventStatus: "SUCCESS",
        eventCategory: "FINANCE",
      }),
      makeEvent({
        eventId: "E2",
        sequenceNo: 2,
        eventStatus: "REJECTED",
        eventCategory: "FINANCE",
      }),
      makeEvent({
        eventId: "E3",
        sequenceNo: 3,
        eventStatus: "SIMULATION",
        eventCategory: "COMMUNICATIONS",
        isSimulation: true,
      }),
      makeEvent({
        eventId: "E4",
        sequenceNo: 4,
        eventStatus: "FAILED",
        eventCategory: "PRODUCTION",
      }),
    ];

    const summary = computeAuditSummaryMetrics(list);
    expect(summary.totalInPeriod).toBe(4);
    expect(summary.successfulCount).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.failedCount).toBe(1);
    expect(summary.simulationCount).toBe(1);
    expect(summary.financialCount).toBe(2);
    expect(summary.operationalCount).toBe(1);
  });

  it("sorts deterministically by occurredAt then sequenceNo and validates custom date intervals", () => {
    const e1 = makeEvent({
      eventId: "E1",
      sequenceNo: 10,
      occurredAt: "2026-11-24T10:00:00.000Z",
    });
    const e2 = makeEvent({
      eventId: "E2",
      sequenceNo: 11,
      occurredAt: "2026-11-24T10:00:00.000Z",
    });
    const sorted = sortAuditEventsChronologically([e1, e2], "desc");
    expect(sorted.map((x) => x.eventId)).toEqual(["E2", "E1"]);

    const invalidCustom = resolveAuditPeriodWindow({
      preset: "custom",
      referenceNowIso: REF_NOW,
      customStartDate: "2026-11-26",
      customEndDate: "2026-11-20",
    });
    expect(invalidCustom.valid).toBe(false);
    expect(invalidCustom.errorAr).toContain("لا يمكن أن يتجاوز");

    const filters: AuditFilterState = {
      searchQuery: "FLAT",
      actorId: "ALL",
      operationGroup: "ALL",
      eventType: "ALL",
      category: "ALL",
      entityType: "MODEL",
      status: "SUCCESS",
      period: "last_7d",
      customStartDate: "2026-11-01",
      customEndDate: "2026-11-25",
      sortDir: "desc",
    };
    const filtered = filterAuditEvents([e1, e2], filters, REF_NOW);
    expect(filtered.periodValid).toBe(true);
    expect(filtered.events).toHaveLength(2);
  });

  it("extracts entity history and correlation chains strictly from real events", () => {
    const events = [
      makeEvent({
        eventId: "A1",
        entityType: "ORDER",
        entityId: "ORD-2026-0042",
        relatedOrderId: "ORD-2026-0042",
        correlationId: "CORR-1",
        occurredAt: "2026-11-20T08:00:00.000Z",
      }),
      makeEvent({
        eventId: "A2",
        entityType: "MATERIAL",
        entityId: "MAT-1",
        relatedOrderId: "ORD-2026-0042",
        correlationId: "CORR-1",
        causationEventId: "A1",
        eventStatus: "REJECTED",
        occurredAt: "2026-11-20T08:00:02.000Z",
      }),
      makeEvent({
        eventId: "A3",
        entityType: "DOOR",
        entityId: "DR-000488",
        relatedOrderId: "ORD-2026-0042",
        occurredAt: "2026-11-21T08:00:00.000Z",
      }),
    ];

    const hist = extractEntityHistory(events, "ORDER", "ORD-2026-0042");
    expect(hist.events.map((e) => e.eventId)).toEqual(["A1", "A2", "A3"]);
    expect(hist.relatedEntities.some((r) => r.entityId === "DR-000488")).toBe(
      true
    );

    const corr = extractCorrelationChain(events, "CORR-1");
    expect(corr.events).toHaveLength(2);
    expect(corr.succeededCount).toBe(1);
    expect(corr.rejectedCount).toBe(1);
    expect(corr.allSucceeded).toBe(false);
  });

  it("validates JSON imports: accepts new events, skips duplicates, flags exact ID conflicts, and blocks secrets", () => {
    const existing = [
      makeEvent({
        eventId: "AUD-2026-0052",
        sourceModule: "16-catalog",
        sourceEventId: "AUD-2026-0052",
      }),
    ];

    const payload = JSON.stringify({
      schemaVersion: AUDIT_SCHEMA_VERSION,
      events: [
        // 1. Exact duplicate
        existing[0],
        // 2. Conflict: same eventId, DIFFERENT data!
        {
          ...existing[0],
          summary: "تلاعب غير مصرح به في سجل قديم",
        },
        // 3. Secret leak
        {
          ...existing[0],
          eventId: "AUD-SECRET-BAD",
          sourceEventId: "AUD-SECRET-BAD",
          after: { apiKey: "sk_live_1234567890abcdef" },
        },
        // 4. Valid new event
        {
          ...existing[0],
          eventId: "AUD-NEW-999",
          sourceEventId: "AUD-NEW-999",
          summary: "حدث جديد صالح للإلحاق.",
        },
      ],
    });

    const report = validateAuditImportJson(payload, existing);
    expect(report.validSyntax).toBe(true);
    expect(report.duplicateSkippedCount).toBe(1);
    expect(report.conflictCount).toBe(1);
    expect(report.secretRejectedCount).toBe(1);
    expect(report.validNewCount).toBe(1);
    expect(report.acceptedEvents[0]?.eventId).toBe("AUD-NEW-999");
    expect(
      report.issues.find((i) => i.kind === "CONFLICT_DIFFERENT_DATA")?.messageAr
    ).toBe(AUDIT_CONFLICT_MESSAGE_AR);
  });

  it("enforces role projection redaction and read-only JSON/CSV export without mutating source events", () => {
    const events = [
      makeEvent({
        eventId: "FIN-1",
        eventCategory: "FINANCE",
        before: { amountSar: 10000 },
        after: { amountSar: 10000 },
      }),
      makeEvent({
        eventId: "ORD-1",
        eventCategory: "ORDERS",
        before: { grandTotalSar: 26024.5, orderStatus: "مسودة" },
        after: { grandTotalSar: 26024.5, orderStatus: "معتمد" },
      }),
      makeEvent({
        eventId: "SEC-1",
        eventCategory: "USERS_SECURITY",
        isSecuritySensitive: true,
      }),
    ];

    expect(applyRoleAuditProjection(events, "customer")).toHaveLength(0);
    expect(applyRoleAuditProjection(events, "distributor")).toHaveLength(0);

    const pmView = applyRoleAuditProjection(events, "production_manager");
    expect(pmView.map((e) => e.eventId)).toEqual(["ORD-1"]);
    expect(pmView[0]?.after?.grandTotalSar).toBe(AUDIT_REDACTED_VALUE_AR);
    expect(pmView[0]?.detailsPartiallyRedactedByRole).toBe(true);

    const jsonStr = buildReadOnlyJsonExport({
      events,
      role: "factory_manager",
      periodLabelAr: "آخر 30 يوماً",
      exportedAtIso: REF_NOW,
    });
    expect(JSON.parse(jsonStr).count).toBe(3);

    const csvStr = buildReadOnlyCsvExport(events);
    expect(csvStr).toContain("FIN-1");
    expect(csvStr).toContain("ORD-1");
  });
});
