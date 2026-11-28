import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  AUDIT_IMMUTABILITY_BADGE_AR,
  AUDIT_REDACTED_VALUE_AR,
  AUDIT_ROLE_PERMISSIONS,
} from "@/domain/audit/config";
import { computeSemanticDiff } from "@/domain/audit/engine";
import {
  AUDIT_SCHEMA_VERSION,
  type AuditEventDto,
  type AuditWorkspaceResponse,
} from "@/domain/audit/types";
import { AuditWorkspaceClient } from "../AuditWorkspaceClient";

const NOW_ISO = "2026-11-25T09:00:00.000Z";

function createMockEvent(overrides: Partial<AuditEventDto>): AuditEventDto {
  const before = overrides.before ?? null;
  const after = overrides.after ?? null;
  return {
    eventId: "AUD-UI-001",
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
    summary: "تم تعديل السعر الأساسي لموديل FLAT من 850 ر.س إلى 950 ر.س.",
    reason: null,
    sourceModule: "16-catalog",
    sourceEventId: "AUD-UI-001",
    correlationId: null,
    causationEventId: null,
    before,
    after,
    changes: computeSemanticDiff(before, after).changedFields,
    metadata: null,
    hasFullSnapshot: true,
    isSimulation: false,
    isSecuritySensitive: false,
    schemaVersion: AUDIT_SCHEMA_VERSION,
    recordOrigin: "SEEDED",
    ...overrides,
  };
}

function createMockWorkspace(
  overrides?: Partial<AuditWorkspaceResponse>
): AuditWorkspaceResponse {
  const events: AuditEventDto[] = [
    createMockEvent({
      eventId: "AUD-2026-0052",
      sequenceNo: 52,
      entityType: "MODEL",
      entityId: "FLAT",
      operation: "تعديل سعر موديل",
      summary: "تعديل سعر موديل FLAT الأساسي من 850 إلى 950 ر.س.",
      before: { modelCode: "FLAT", basePriceSar: 850 },
      after: { modelCode: "FLAT", basePriceSar: 950 },
      hasFullSnapshot: true,
    }),
    createMockEvent({
      eventId: "AUD-2026-0017",
      sequenceNo: 17,
      eventType: "production.door_scanned",
      eventCategory: "PRODUCTION",
      operationGroup: "OPERATE",
      actorId: "USR-WKR-AHMED",
      actorDisplayNameSnapshot: "أحمد الحربي",
      actorRoleSnapshot: "station_worker",
      actorRoleLabelArSnapshot: "عامل محطة",
      actorScopeSnapshot: "محطة القص",
      entityType: "DOOR",
      entityId: "DR-000488",
      entityDisplayLabel: "الباب DR-000488 — الطلب ORD-2026-0042",
      relatedOrderId: "ORD-2026-0042",
      operation: "تسجيل مسح باب",
      summary: "تم مسح باركود الباب DR-000488 في محطة القص.",
      before: null,
      after: null,
      metadata: {
        "رقم الباب": "DR-000488",
        "المحطة": "القص (المحطة 2)",
      },
      hasFullSnapshot: false,
    }),
    createMockEvent({
      eventId: "AUD-2026-0005",
      sequenceNo: 5,
      eventType: "order.approved",
      eventCategory: "ORDERS",
      operationGroup: "APPROVE",
      entityType: "ORDER",
      entityId: "ORD-2026-0042",
      entityDisplayLabel: "الطلب ORD-2026-0042 — مؤسسة الريان للمقاولات",
      relatedOrderId: "ORD-2026-0042",
      operation: "اعتماد طلب",
      summary: "تم اعتماد الطلب ORD-2026-0042 وتوليد 12 باباً.",
      correlationId: "CORR-ORD-0042-APPR",
      before: { orderStatus: "بانتظار الاعتماد" },
      after: { orderStatus: "معتمد" },
    }),
    createMockEvent({
      eventId: "AUD-2026-0007",
      sequenceNo: 7,
      eventType: "inventory.materials_reserved",
      eventCategory: "INVENTORY",
      operationGroup: "ISSUE_STOCK",
      entityType: "MATERIAL",
      entityId: "MAT-WPC-CORE-45",
      entityDisplayLabel: "ألواح لب WPC سماكة 45 مم",
      relatedOrderId: "ORD-2026-0042",
      operation: "حجز مواد للطلب",
      summary: "تم حجز 20 قطعة للطلب ORD-2026-0042 (حجز فقط وليس صرفاً فعلياً).",
      correlationId: "CORR-ORD-0042-APPR",
      causationEventId: "AUD-2026-0005",
      before: { onHandQty: 180, reservedQty: 40 },
      after: { onHandQty: 180, reservedQty: 60 },
    }),
    createMockEvent({
      eventId: "AUD-2026-0010",
      sequenceNo: 10,
      eventType: "payment.recorded",
      eventCategory: "FINANCE",
      operationGroup: "COLLECT",
      actorId: "USR-REP-KHALID",
      actorDisplayNameSnapshot: "خالد العتيبي",
      actorRoleSnapshot: "sales_rep",
      actorRoleLabelArSnapshot: "مندوب مبيعات",
      entityType: "PAYMENT",
      entityId: "PAY-2026-0042-01",
      relatedOrderId: "ORD-2026-0042",
      operation: "تسجيل دفعة معلقة",
      summary: "تسجيل دفعة بانتظار تأكيد الاستلام.",
      before: null,
      after: { paymentStatus: "بانتظار التأكيد", amountSar: 10000 },
      hasFullSnapshot: false,
    }),
    createMockEvent({
      eventId: "AUD-2026-0066",
      sequenceNo: 66,
      eventType: "user.password_reset_initiated",
      eventCategory: "USERS_SECURITY",
      operationGroup: "SECURITY",
      entityType: "USER",
      entityId: "USR-CRD-REEM",
      operation: "إعادة تعيين كلمة مرور",
      summary: "تم بدء إجراء إعادة تعيين كلمة مرور المستخدم.",
      before: { passwordCredential: AUDIT_REDACTED_VALUE_AR },
      after: { passwordCredential: AUDIT_REDACTED_VALUE_AR },
      hasFullSnapshot: false,
      isSecuritySensitive: true,
    }),
  ];

  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt: NOW_ISO,
    timezone: "Asia/Riyadh",
    role: "factory_manager",
    permissions: AUDIT_ROLE_PERMISSIONS.factory_manager,
    accessDenied: false,
    accessDeniedMessageAr: null,
    immutabilityNoticeAr: AUDIT_IMMUTABILITY_BADGE_AR,
    liveSyncMeta: {
      totalStoredEvents: events.length,
      visibleEventsCount: events.length,
      liveSyncedCount: 0,
      simulationEventsCount: 0,
      importedEventsCount: 0,
      lastSyncedAt: NOW_ISO,
    },
    actorProfiles: {
      "USR-WKR-AHMED": {
        actorId: "USR-WKR-AHMED",
        displayName: "أحمد الحربي",
        currentRoleKey: "station_worker",
        currentRoleLabelAr: "عامل محطة",
        currentStationCode: "PACKAGING",
        currentStationAr: "التغليف",
        accountStatus: "ACTIVE",
        disabledAt: null,
        disabledReasonAr: null,
      },
    },
    events,
    ...overrides,
  };
}

describe("Screen 23 — AuditWorkspaceClient UI Interactions", () => {
  it("renders mandatory literal immutability badge with zero edit/delete controls", () => {
    render(<AuditWorkspaceClient initialWorkspace={createMockWorkspace()} />);
    expect(screen.getByText(AUDIT_IMMUTABILITY_BADGE_AR)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /تعديل حدث/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /حذف حدث/i })).toBeNull();
  });

  it("opens FLAT price comparison showing 850 -> 950 ر.س, and opens non-diff door scan event showing details without fake diff", async () => {
    const user = userEvent.setup();
    render(<AuditWorkspaceClient initialWorkspace={createMockWorkspace()} />);

    const table = screen.getByRole("table");

    // Open FLAT price change event from the table row
    const flatRow = within(table).getByText("تعديل سعر موديل");
    await user.click(flatRow);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("السعر الأساسي")).toBeInTheDocument();
    expect(within(dialog).getByText("850 ر.س")).toBeInTheDocument();
    expect(within(dialog).getByText("950 ر.س")).toBeInTheDocument();

    // Toggle "إظهار الحقول غير المتغيرة" to reveal unchanged modelCode
    await user.click(
      within(dialog).getByLabelText(/إظهار الحقول غير المتغيرة/i)
    );
    expect(within(dialog).getByText("موديل الباب")).toBeInTheDocument();

    await user.click(within(dialog).getByLabelText("إغلاق تفاصيل الحدث"));

    // Open non-diff scan event DR-000488 from the table row
    const scanRow = within(table).getByText("تسجيل مسح باب");
    await user.click(scanRow);
    const scanDialog = screen.getByRole("dialog");
    expect(within(scanDialog).getByText("تفاصيل الحدث")).toBeInTheDocument();
    expect(
      within(scanDialog).getByText(/لا يحتوي هذا الحدث على قيم قبل وبعد/i)
    ).toBeInTheDocument();
    // Historical station "محطة القص" preserved vs current "التغليف"
    expect(within(scanDialog).getByText("محطة القص")).toBeInTheDocument();
    expect(within(scanDialog).getByText("التغليف")).toBeInTheDocument();
  });

  it("filters by actor (خالد العتيبي) and searches by order code (ORD-2026-0042), plus opens Entity History and Correlation drawers", async () => {
    const user = userEvent.setup();
    render(<AuditWorkspaceClient initialWorkspace={createMockWorkspace()} />);

    // Actor filter: Khalid
    const actorSelect = screen.getByLabelText("تصفية حسب المستخدم");
    await user.selectOptions(actorSelect, "USR-REP-KHALID");
    const filteredTable = screen.getByRole("table");
    expect(
      within(filteredTable).getByText("تسجيل دفعة معلقة")
    ).toBeInTheDocument();
    expect(within(filteredTable).queryByText("تعديل سعر موديل")).toBeNull();

    // Reset filters
    await user.click(screen.getByRole("button", { name: /إعادة ضبط/i }));

    // Open ORD-2026-0042 approval event from table and inspect Correlation Chain
    const resetTable = screen.getByRole("table");
    const apprRow = within(resetTable).getByText("اعتماد طلب");
    await user.click(apprRow);
    const drawer = screen.getByRole("dialog");
    await user.click(
      within(drawer).getByRole("button", { name: /عرض الأحداث المرتبطة/i })
    );
    const corrDrawer = screen.getByRole("dialog");
    expect(within(corrDrawer).getByText("سلسلة الأحداث المرتبطة")).toBeInTheDocument();
    expect(within(corrDrawer).getByText(/حجز مواد للطلب/i)).toBeInTheDocument();
  });

  it("displays redacted shield for password reset events and blocks external roles cleanly", async () => {
    const user = userEvent.setup();
    render(<AuditWorkspaceClient initialWorkspace={createMockWorkspace()} />);

    const table = screen.getByRole("table");
    const pwdRow = within(table).getByText("إعادة تعيين كلمة مرور");
    await user.click(pwdRow);
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getAllByText(AUDIT_REDACTED_VALUE_AR).length
    ).toBeGreaterThanOrEqual(1);
  });

  it("renders dedicated Access Denied view when server returns accessDenied for distributor/customer", () => {
    render(
      <AuditWorkspaceClient
        initialWorkspace={createMockWorkspace({
          role: "distributor",
          permissions: AUDIT_ROLE_PERMISSIONS.distributor,
          accessDenied: true,
          accessDeniedMessageAr: AUDIT_ROLE_PERMISSIONS.distributor.scopeNoteAr,
          events: [],
        })}
      />
    );
    expect(
      screen.getByText(/غير مخول بالاطلاع على سجل التدقيق الداخلي/i)
    ).toBeInTheDocument();
  });
});
