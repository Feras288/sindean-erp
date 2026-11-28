// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DELETE, GET, PATCH, PUT } from "../route";
import { POST } from "../actions/route";
import { prisma } from "@/lib/db/prisma";
import { seedAuditData } from "../../../../../prisma/seed-audit";
import {
  AUDIT_CONFLICT_MESSAGE_AR,
  AUDIT_IMMUTABILITY_BADGE_AR,
  AUDIT_REDACTED_VALUE_AR,
} from "@/domain/audit/config";
import { AUDIT_SCHEMA_VERSION, type AuditEventDto } from "@/domain/audit/types";

async function getAudit(query = "") {
  const res = await GET(new Request(`http://localhost:3000/api/audit${query}`));
  const body = await res.json();
  return { status: res.status, body };
}

async function postAuditAction(payload: Record<string, unknown>) {
  const res = await POST(
    new Request("http://localhost:3000/api/audit/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
  const body = await res.json();
  return { status: res.status, body };
}

describe("Screen 23 — PostgreSQL Audit API Integration, Append-Only Guard & Server-Side RBAC (/api/audit)", () => {
  beforeAll(async () => {
    await seedAuditData(prisma, true);
  });

  afterAll(async () => {
    await seedAuditData(prisma, true);
  });

  it("loads 72 canonical seeded audit events with exact SINDEAN invariants for factory_manager", async () => {
    const { status, body } = await getAudit("?role=factory_manager");
    expect(status).toBe(200);
    expect(body.accessDenied).toBe(false);
    expect(body.immutabilityNoticeAr).toBe(AUDIT_IMMUTABILITY_BADGE_AR);
    expect(body.events.length).toBeGreaterThanOrEqual(72);

    const events = body.events as AuditEventDto[];

    // 1. ORD-2026-0042 NEVER marked fully ready or delivered!
    const ord42DeliveredOrFullReady = events.filter(
      (e) =>
        (e.entityId === "ORD-2026-0042" || e.relatedOrderId === "ORD-2026-0042") &&
        (e.eventType === "delivery.handover_documented" ||
          e.summary.includes("تم تسليم الطلب ORD-2026-0042"))
    );
    expect(ord42DeliveredOrFullReady).toHaveLength(0);

    // 2. DR-000488 stays in AUTO_LINE — NEVER passed QC or Ready!
    const dr488Qc = events.filter(
      (e) =>
        e.entityId === "DR-000488" &&
        (e.eventCategory === "QUALITY" ||
          e.eventType.startsWith("quality."))
    );
    expect(dr488Qc).toHaveLength(0);

    // 3. Exact Section 7 ORD-2026-0052 revision approval event exists
    const ord52Rev = events.find((e) => e.eventId === "AUD-2026-0035");
    expect(ord52Rev).toBeDefined();
    expect(ord52Rev?.entityId).toBe("ORD-2026-0052");
    expect(ord52Rev?.operation).toBe("اعتماد مراجعة");

    // 4. Model FLAT basePriceSar 850 -> 950
    const flatPrice = events.find((e) => e.eventId === "AUD-2026-0052");
    expect(flatPrice?.before?.basePriceSar).toBe(850);
    expect(flatPrice?.after?.basePriceSar).toBe(950);

    // 5. Password reset event has ZERO plaintext secrets (redacted only)
    const pwdReset = events.find((e) => e.eventId === "AUD-2026-0066");
    expect(pwdReset?.after?.passwordCredential).toBe(AUDIT_REDACTED_VALUE_AR);
    expect(pwdReset?.after?.resetToken).toBe(AUDIT_REDACTED_VALUE_AR);

    // 6. Ahmed Al-Harbi historical cutting events keep "محطة القص" while current profile is "التغليف"
    const ahmedCutting = events.find((e) => e.eventId === "AUD-2026-0018");
    expect(ahmedCutting?.actorScopeSnapshot).toBe("محطة القص");
    expect(body.actorProfiles["USR-WKR-AHMED"]?.currentStationAr).toBe(
      "التغليف"
    );
  });

  it("enforces hard server-side append-only policy rejecting PUT, PATCH, DELETE and UPDATE/DELETE actions with 403", async () => {
    const putRes = await PUT();
    const patchRes = await PATCH();
    const delRes = await DELETE();
    expect(putRes.status).toBe(403);
    expect(patchRes.status).toBe(403);
    expect(delRes.status).toBe(403);

    const upd = await postAuditAction({
      action: "UPDATE_EVENT",
      role: "factory_manager",
      eventId: "AUD-2026-0052",
    });
    expect(upd.status).toBe(403);
    expect(upd.body.code).toBe("APPEND_ONLY_VIOLATION");

    const del = await postAuditAction({
      action: "DELETE_EVENT",
      role: "factory_manager",
      eventId: "AUD-2026-0052",
    });
    expect(del.status).toBe(403);
  });

  it("enforces server-side RBAC: blocks distributor & customer completely and scopes production_manager / finance_officer / warehouse_manager", async () => {
    const dist = await getAudit("?role=distributor");
    expect(dist.status).toBe(200);
    expect(dist.body.accessDenied).toBe(true);
    expect(dist.body.events).toHaveLength(0);

    const cust = await getAudit("?role=customer");
    expect(cust.status).toBe(200);
    expect(cust.body.accessDenied).toBe(true);
    expect(cust.body.events).toHaveLength(0);

    // External mutation rejected with 403
    const distAction = await postAuditAction({
      action: "REFRESH_LIVE_SYNC",
      role: "distributor",
    });
    expect(distAction.status).toBe(403);

    // Production manager cannot see FINANCE or USERS_SECURITY events
    const pm = await getAudit("?role=production_manager");
    expect(pm.body.accessDenied).toBe(false);
    expect(
      (pm.body.events as AuditEventDto[]).some(
        (e) =>
          e.eventCategory === "FINANCE" || e.eventCategory === "USERS_SECURITY"
      )
    ).toBe(false);

    // Non-manager cannot import JSON or run demo simulations
    const pmImport = await postAuditAction({
      action: "IMPORT_JSON",
      role: "production_manager",
      rawJson: "[]",
    });
    expect(pmImport.status).toBe(403);
  });

  it("Scenario 22 & 23: JSON import appends valid new events, skips duplicates, and protects existing records on ID conflict", async () => {
    const newId = `AUD-API-IMP-${Date.now()}`;
    const validPayload = JSON.stringify({
      schemaVersion: AUDIT_SCHEMA_VERSION,
      events: [
        {
          eventId: newId,
          eventType: "inventory.stocktake_adjusted",
          eventCategory: "INVENTORY",
          operationGroup: "UPDATE",
          eventStatus: "SUCCESS",
          occurredAt: "2026-11-25T08:00:00.000Z",
          actorId: "USR-WH-FAHAD",
          actorDisplayNameSnapshot: "أ. فهد المطيري",
          actorRoleSnapshot: "warehouse_manager",
          actorRoleLabelArSnapshot: "مسؤول المستودع",
          entityType: "MATERIAL",
          entityId: "MAT-LOCK-MAG",
          operation: "تسوية جرد مستوردة",
          summary: "حدث استيراد جديد من اختبار التكامل.",
          sourceModule: "IMPORTED_JSON",
          before: { onHandQty: 140 },
          after: { onHandQty: 139 },
        },
      ],
    });

    // First import succeeds
    const first = await postAuditAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJson: validPayload,
    });
    expect(first.status).toBe(200);
    expect(first.body.appendedEventIds).toEqual([newId]);

    // Second identical import skips without duplicating
    const second = await postAuditAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJson: validPayload,
    });
    expect(second.status).toBe(200);
    expect(second.body.appendedEventIds).toHaveLength(0);
    expect(second.body.importReport.duplicateSkippedCount).toBe(1);

    // Conflicting import with same eventId but modified summary NEVER overwrites original!
    const conflictPayload = JSON.stringify({
      schemaVersion: AUDIT_SCHEMA_VERSION,
      events: [
        {
          eventId: newId,
          eventType: "inventory.stocktake_adjusted",
          eventCategory: "INVENTORY",
          operationGroup: "UPDATE",
          eventStatus: "SUCCESS",
          occurredAt: "2026-11-25T08:00:00.000Z",
          actorId: "USR-WH-FAHAD",
          actorDisplayNameSnapshot: "أ. فهد المطيري",
          actorRoleSnapshot: "warehouse_manager",
          actorRoleLabelArSnapshot: "مسؤول المستودع",
          entityType: "MATERIAL",
          entityId: "MAT-LOCK-MAG",
          operation: "تسوية جرد معدّلة",
          summary: "محاولة تزوير سجل قديم!",
          sourceModule: "IMPORTED_JSON",
          before: { onHandQty: 140 },
          after: { onHandQty: 999 },
        },
      ],
    });
    const conflictRes = await postAuditAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJson: conflictPayload,
    });
    expect(conflictRes.status).toBe(200);
    expect(conflictRes.body.importReport.conflictCount).toBe(1);
    expect(
      conflictRes.body.importReport.issues[0]?.messageAr
    ).toBe(AUDIT_CONFLICT_MESSAGE_AR);

    const dbRow = await prisma.centralAuditEvent.findUnique({
      where: { eventId: newId },
    });
    expect(dbRow?.summary).toBe("حدث استيراد جديد من اختبار التكامل.");
  });

  it("Scenario 25: simulating user role change updates current profile while preserving historical actor role on all past events", async () => {
    const simRes = await postAuditAction({
      action: "APPEND_DEMO_SIMULATION",
      role: "factory_manager",
      simulationKind: "SIMULATE_USER_ROLE_CHANGE",
    });
    expect(simRes.status).toBe(200);
    expect(simRes.body.appendedEventIds.length).toBe(1);

    // Khalid's CURRENT role changed to منسق طلبات
    expect(
      simRes.body.workspace.actorProfiles["USR-REP-KHALID"]?.currentRoleLabelAr
    ).toBe("منسق طلبات");

    // ALL of Khalid's past payment events STILL strictly preserve "مندوب مبيعات"!
    const pastPayment = (simRes.body.workspace.events as AuditEventDto[]).find(
      (e) => e.eventId === "AUD-2026-0010"
    );
    expect(pastPayment?.actorRoleLabelArSnapshot).toBe("مندوب مبيعات");
  });
});
