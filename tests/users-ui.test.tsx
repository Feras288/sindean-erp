import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { UsersWorkspaceClient } from "@/components/users/UsersWorkspaceClient";
import { CANONICAL_RULES_STATIONS } from "@/domain/rules-studio/config";
import { IAM_SECURITY_DISCLOSURE_AR } from "@/domain/users/config";
import { getWorkspacePermissionsForRole } from "@/domain/users/engine";
import {
  IAM_USERS_SCHEMA_VERSION,
  type IamUsersWorkspaceResponse,
} from "@/domain/users/types";

function buildMockWorkspace(
  actingRole: "factory_manager" | "distributor" = "factory_manager"
): IamUsersWorkspaceResponse {
  const perms = getWorkspacePermissionsForRole(actingRole);
  const stations = CANONICAL_RULES_STATIONS.map((s) => ({
    stationId: s.stationId,
    stationCode: s.stationCode,
    stationNameAr: s.stationNameAr,
    sequence: s.standardOrder,
    expectedDurationMinutes: s.illustrativeMinutes,
    activeStatus: "ACTIVE" as const,
    teamNameAr: s.teamNameAr,
    assignedWorkersCount: s.stationCode === "CUTTING" ? 2 : 1,
  }));

  const users: IamUsersWorkspaceResponse["users"] =
    actingRole === "distributor"
      ? []
      : [
          {
            userId: "USR-FM-001",
            fullName: "م. عبدالكريم السديري",
            mobile: "050 100 0001",
            normalizedMobile: "+966501000001",
            maskedMobile: "050 •••• 001",
            email: "manager@sindean.sa",
            roleId: "factory_manager",
            roleNameAr: "مدير المصنع",
            accountType: "INTERNAL",
            status: "active",
            mustChangePassword: false,
            hasTempPasswordIssued: false,
            tempPasswordIssuedAt: null,
            assignedStationId: null,
            assignedStationCode: null,
            assignedStationNameAr: null,
            linkedCustomerId: null,
            linkedCustomerNameAr: null,
            linkedDistributorId: null,
            linkedDistributorNameAr: null,
            salesScopeId: null,
            scopeSummaryAr: "كافة كيانات وبيانات المصنع",
            notesAr: null,
            createdAt: "2026-06-01T08:00:00.000Z",
            updatedAt: "2026-11-24T08:00:00.000Z",
            lastLoginAt: "2026-11-25T06:42:00.000Z",
            lastRoleChangeAt: null,
            lastPasswordResetAt: null,
            activatedAt: "2026-06-01T08:00:00.000Z",
            createdBy: "النظام",
            disabledAt: null,
            disabledBy: null,
            disabledReasonCode: null,
            disabledReasonAr: null,
            activeSessionsCount: 1,
            totalSessionsCount: 1,
            isProtectedLastAdmin: true,
            source: "SEEDED",
            sessions: [
              {
                sessionId: "SES-DEMO-001",
                userId: "USR-FM-001",
                userName: "م. عبدالكريم السديري",
                userRole: "factory_manager",
                deviceLabelAr: "محطة مكتب المدير",
                clientSummaryAr: "الرياض",
                ipHint: "10.20.1.11",
                isSimulated: true,
                status: "active",
                createdAt: "2026-11-25T05:00:00.000Z",
                lastActivityAt: "2026-11-25T08:00:00.000Z",
                revokedAt: null,
                revokedBy: null,
                revocationReasonAr: null,
              },
            ],
            bindings: [],
            passwordResets: [],
          },
          {
            userId: "USR-SW-002",
            fullName: "أحمد الحربي",
            mobile: "050 100 0102",
            normalizedMobile: "+966501000102",
            maskedMobile: "050 •••• 102",
            email: "ahmad.harbi@sindean.sa",
            roleId: "station_worker",
            roleNameAr: "عامل المحطة",
            accountType: "INTERNAL",
            status: "active",
            mustChangePassword: false,
            hasTempPasswordIssued: false,
            tempPasswordIssuedAt: null,
            assignedStationId: "ST-CUTTING",
            assignedStationCode: "CUTTING",
            assignedStationNameAr: "القص",
            linkedCustomerId: null,
            linkedCustomerNameAr: null,
            linkedDistributorId: null,
            linkedDistributorNameAr: null,
            salesScopeId: null,
            scopeSummaryAr: "محطة عمل واحدة فعالة: القص (CUTTING)",
            notesAr: null,
            createdAt: "2026-07-01T08:00:00.000Z",
            updatedAt: "2026-11-24T08:00:00.000Z",
            lastLoginAt: "2026-11-25T07:10:00.000Z",
            lastRoleChangeAt: null,
            lastPasswordResetAt: null,
            activatedAt: "2026-07-01T08:00:00.000Z",
            createdBy: "م. عبدالكريم السديري",
            disabledAt: null,
            disabledBy: null,
            disabledReasonCode: null,
            disabledReasonAr: null,
            activeSessionsCount: 0,
            totalSessionsCount: 0,
            isProtectedLastAdmin: false,
            source: "SEEDED",
            sessions: [],
            bindings: [],
            passwordResets: [],
          },
          {
            userId: "USR-SW-006",
            fullName: "فني يوسف البقمي",
            mobile: "050 100 0106",
            normalizedMobile: "+966501000106",
            maskedMobile: "050 •••• 106",
            email: null,
            roleId: "station_worker",
            roleNameAr: "عامل المحطة",
            accountType: "INTERNAL",
            status: "pending_activation",
            mustChangePassword: true,
            hasTempPasswordIssued: true,
            tempPasswordIssuedAt: "2026-11-24T08:00:00.000Z",
            assignedStationId: "ST-CUTTING",
            assignedStationCode: "CUTTING",
            assignedStationNameAr: "القص",
            linkedCustomerId: null,
            linkedCustomerNameAr: null,
            linkedDistributorId: null,
            linkedDistributorNameAr: null,
            salesScopeId: null,
            scopeSummaryAr: "محطة عمل واحدة فعالة: القص (CUTTING)",
            notesAr: null,
            createdAt: "2026-11-24T08:00:00.000Z",
            updatedAt: "2026-11-24T08:00:00.000Z",
            lastLoginAt: null,
            lastRoleChangeAt: null,
            lastPasswordResetAt: null,
            activatedAt: null,
            createdBy: "م. عبدالكريم السديري",
            disabledAt: null,
            disabledBy: null,
            disabledReasonCode: null,
            disabledReasonAr: null,
            activeSessionsCount: 0,
            totalSessionsCount: 0,
            isProtectedLastAdmin: false,
            source: "SEEDED",
            sessions: [],
            bindings: [],
            passwordResets: [],
          },
        ];

  return {
    schemaVersion: IAM_USERS_SCHEMA_VERSION,
    generatedAt: "2026-11-25T10:00:00.000Z",
    actingRole,
    actingUserId: actingRole === "distributor" ? "USR-DIST-001" : "USR-FM-001",
    actingUserName:
      actingRole === "distributor" ? "أ. وليد باوزير" : "م. عبدالكريم السديري",
    actingRoleNameAr: actingRole === "distributor" ? "الموزع" : "مدير المصنع",
    actingPermissions: perms,
    kpis: {
      totalUsers: users.length,
      activeUsers: users.filter((u) => u.status === "active").length,
      disabledUsers: 0,
      pendingActivationUsers: users.filter(
        (u) => u.status === "pending_activation"
      ).length,
      stationWorkersAssigned: 2,
      canonicalStationsCount: 5,
      externalAccountsUsers: 0,
      distributorsUsers: 0,
      customersUsers: 0,
      usersWithActiveSessions: users.length > 0 ? 1 : 0,
      totalActiveSessions: users.length > 0 ? 1 : 0,
      activeAdminsCount: users.length > 0 ? 1 : 0,
    },
    users,
    sessions: users.flatMap((u) => u.sessions),
    auditEvents:
      actingRole === "distributor"
        ? []
        : [
            {
              eventId: "IAM-AUD-0001",
              targetUserId: "USR-SW-002",
              targetUserName: "أحمد الحربي",
              targetUserRole: "station_worker",
              action: "STATION_CHANGED",
              actionLabelAr: "تغيير محطة عامل",
              actorId: "USR-FM-001",
              actorName: "م. عبدالكريم السديري",
              actorRole: "factory_manager",
              occurredAt: "2026-11-20T09:00:00.000Z",
              previousValueAr: "التلبيس",
              nextValueAr: "القص",
              reasonAr: "نقل تشغيلي",
              sessionRef: null,
              details: null,
            },
          ],
    stations,
    commercialAccounts: [
      {
        accountId: "BP-DIST-MODERN",
        accountType: "DISTRIBUTOR",
        displayName: "معرض الأبواب الحديثة — جدة",
        city: "جدة",
        status: "ACTIVE",
        billingResponsibilityAr: "الموزع هو الجهة الملزمة بالسداد",
        linkedUsersCount: 2,
      },
      {
        accountId: "BP-CUST-RAYYAN",
        accountType: "CUSTOMER",
        displayName: "مؤسسة الريان للمقاولات",
        city: "الرياض",
        status: "ACTIVE",
        billingResponsibilityAr: "عميل مباشر",
        linkedUsersCount: 1,
      },
    ],
    historicalRecords: [],
    securityNoticeAr: IAM_SECURITY_DISCLOSURE_AR,
  };
}

describe("Screen 18 — UsersWorkspaceClient UI", () => {
  it("renders user directory, honest never-logged-in label, and opens User Details Drawer", async () => {
    const user = userEvent.setup();
    render(<UsersWorkspaceClient initialWorkspace={buildMockWorkspace()} />);

    expect(
      screen.getByRole("heading", { name: "المستخدمون والأدوار" })
    ).toBeInTheDocument();
    expect(screen.getAllByText("أحمد الحربي").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/لم يسجل دخولاً بعد/).length).toBeGreaterThan(0);

    // Open User Details Drawer
    await user.click(screen.getAllByRole("button", { name: /أحمد الحربي/ })[0]!);
    const drawer = screen.getByTestId("user-details-drawer");
    expect(drawer).toBeInTheDocument();
    expect(within(drawer).getByText(/محطة عمل واحدة فعالة: القص/)).toBeInTheDocument();
  });

  it("switches to Read-Only Permission Matrix and explains sales_rep payment confirmation denial without mutating permissions", async () => {
    const user = userEvent.setup();
    render(<UsersWorkspaceClient initialWorkspace={buildMockWorkspace()} />);

    await user.click(screen.getByRole("tab", { name: /مصفوفة الصلاحيات/ }));
    expect(
      screen.getByText(/قراءة فقط — لا تتغير بالنقر/)
    ).toBeInTheDocument();

    const inspector = screen.getByTestId("permission-inspector-card");
    expect(within(inspector).getByText("تأكيد استلام دفعة")).toBeInTheDocument();
    expect(within(inspector).getAllByText("غير مسموح").length).toBeGreaterThan(0);
    expect(within(inspector).getAllByText(/فصل الواجبات/).length).toBeGreaterThan(0);
  });

  it("displays Last Admin Protection block inside Disable Modal and renders Station 11 Eligibility Tester", async () => {
    const user = userEvent.setup();
    render(<UsersWorkspaceClient initialWorkspace={buildMockWorkspace()} />);

    // Click Disable on sole active Factory Manager (first row in sorted table or find row)
    const disableBtns = screen.getAllByRole("button", { name: "تعطيل" });
    await user.click(disableBtns[2]!); // Sorted alphabetically in Arabic: أحمد، فني، م. عبدالكريم
    const disableModal = screen.getByTestId("disable-user-modal");
    expect(
      within(disableModal).getByTestId("last-admin-block-alert")
    ).toHaveTextContent("آخر حساب إداري نشط");

    await user.click(
      within(disableModal).getAllByRole("button", { name: "إغلاق" })[0]!
    );

    // Open Audit & Sessions tab and check Station 11 eligibility verdict for أحمد الحربي on AUTO_LINE
    await user.click(screen.getByRole("tab", { name: /سجل الإدارة والجلسات/ }));
    const verdict = screen.getByTestId("station-eligibility-verdict");
    expect(verdict).toHaveTextContent(
      "هذا المستخدم غير مخوّل للعمل في محطة الخط الآلي. محطته الحالية: القص."
    );
  });

  it("renders one-time temporary password modal on user creation and clears it from DOM on close", async () => {
    const user = userEvent.setup();
    const ws = buildMockWorkspace();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          workspace: ws,
          messageAr: "تم إنشاء الحساب بنجاح",
          oneTimeTempPassword: "SND-TEST-9941!22",
          tempPasswordWarningAr: "عرض لمرة واحدة فقط",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<UsersWorkspaceClient initialWorkspace={ws} />);
    await user.click(screen.getByRole("button", { name: /مستخدم جديد/ }));

    await user.type(
      screen.getByPlaceholderText("مثال: م. عبدالرحمن الشمري"),
      "فني قص جديد"
    );
    await user.type(
      screen.getByPlaceholderText("05XXXXXXXX أو +9665XXXXXXXX"),
      "0509112233"
    );
    await user.selectOptions(screen.getByLabelText("محطة العمل"), "CUTTING");
    await user.click(
      screen.getByRole("button", { name: /إنشاء الحساب وإصدار كلمة مؤقتة/ })
    );

    const modal = await screen.findByTestId("one-time-temp-password-modal");
    expect(within(modal).getByTestId("one-time-temp-password-value")).toHaveTextContent(
      "SND-TEST-9941!22"
    );

    await user.click(
      within(modal).getByRole("button", { name: /إغلاق ومسح القيمة/ })
    );
    expect(
      screen.queryByTestId("one-time-temp-password-modal")
    ).not.toBeInTheDocument();
    expect(screen.queryByText("SND-TEST-9941!22")).not.toBeInTheDocument();
  });

  it("shows server-enforced restricted view for external distributor role", () => {
    render(
      <UsersWorkspaceClient
        initialWorkspace={buildMockWorkspace("distributor")}
      />
    );
    expect(
      screen.getByTestId("server-rbac-restricted-panel")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /مستخدم جديد/ })).not.toBeInTheDocument();
  });
});
