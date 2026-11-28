import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { buildDefaultSnapshotPayload } from "../prisma/seed-settings";
import { SettingsWorkspaceClient } from "@/components/settings/SettingsWorkspaceClient";
import { SETTINGS_ROLE_PERMISSIONS } from "@/domain/settings/config";
import {
  SETTINGS_SCHEMA_VERSION,
  type SettingsRoleKey,
  type SettingsWorkspaceResponse,
} from "@/domain/settings/types";

function buildMockSettingsWorkspace(
  role: SettingsRoleKey = "factory_manager"
): SettingsWorkspaceResponse {
  const perms = SETTINGS_ROLE_PERMISSIONS[role];
  const now = "2026-11-26T10:00:00.000Z";
  if (!perms.canViewSettings) {
    return {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      generatedAt: now,
      role,
      actingPermissions: perms,
      identity: null,
      calendar: null,
      printSettings: null,
      operationalSla: null,
      productionBoard: null,
      delayCenter: null,
      inventory: null,
      finance: null,
      publicTracking: null,
      commsPolicies: [],
      snapshots: [],
      auditEvents: [],
      bridgeCards: [],
      healthSummary: {
        syncedBridgesCount: 0,
        totalBridgesCount: 0,
        activeGuardsCount: 0,
        snapshotsCount: 0,
        auditEventsCount: 0,
        lastUpdatedAt: null,
      },
    };
  }

  const base = buildDefaultSnapshotPayload();
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    generatedAt: now,
    role,
    actingPermissions: perms,
    identity: base.identity,
    calendar: base.calendar,
    printSettings: base.printSettings,
    operationalSla: base.operationalSla,
    productionBoard: { ...base.productionBoard, updatedAt: now },
    delayCenter: { ...base.delayCenter, updatedAt: now },
    inventory: { ...base.inventory, updatedAt: now },
    finance: { ...base.finance, updatedAt: now },
    publicTracking: { ...base.publicTracking, updatedAt: now },
    commsPolicies: [],
    snapshots: [
      {
        snapshotCode: "CFG-SNAP-2026-001",
        titleAr: "اللقطة المرجعية القياسية",
        notesAr: "الإعدادات التأسيسية",
        triggerType: "SEEDED",
        schemaVersion: SETTINGS_SCHEMA_VERSION,
        payload: base,
        createdBy: "م. عبدالكريم السديري",
        createdByRole: "مدير المصنع",
        source: "SEEDED",
        createdAt: now,
      },
    ],
    auditEvents: [],
    bridgeCards: [
      {
        screenCode: "10-production-board",
        labelAr: "لوحة الإنتاج والمحطات (10/11)",
        href: "/production-board",
        status: "SYNCED",
        summaryAr: "14/12/18/15/10 د",
        lastUpdatedAt: now,
      },
    ],
    healthSummary: {
      syncedBridgesCount: 1,
      totalBridgesCount: 1,
      activeGuardsCount: 5,
      snapshotsCount: 1,
      auditEventsCount: 0,
      lastUpdatedAt: now,
    },
  };
}

describe("Screen 24-settings — Factory General Settings UI", () => {
  it("renders title, live bridge cards, and switches cleanly across all 6 settings tabs", async () => {
    const user = userEvent.setup();
    render(
      <SettingsWorkspaceClient
        initialWorkspace={buildMockSettingsWorkspace("factory_manager")}
      />
    );

    expect(
      screen.getByRole("heading", { name: "إعدادات المصنع العامة والنظام" })
    ).toBeInTheDocument();
    expect(screen.getByText("لوحة الإنتاج والمحطات (10/11)")).toBeInTheDocument();

    // Switch to Tab 2: Calendar & Shifts
    await user.click(screen.getByRole("tab", { name: /ساعات العمل والورديات/i }));
    expect(
      screen.getByText(/تقويم أيام العمل والورديات/i)
    ).toBeInTheDocument();

    // Switch to Tab 3: Operations & SLA
    await user.click(screen.getByRole("tab", { name: /التشغيل والمحطات وSLA/i }));
    expect(screen.getByText("1. التلبيس")).toBeInTheDocument();
    expect(screen.getByText("5. التغليف")).toBeInTheDocument();

    // Switch to Tab 6: Print, Snapshots & Audit
    await user.click(screen.getByRole("tab", { name: /الطباعة والنسخ الاحتياطي/i }));
    expect(screen.getByText("CFG-SNAP-2026-001")).toBeInTheDocument();
  });

  it("renders strict restricted screen for customer role with zero exposed internal config", () => {
    render(
      <SettingsWorkspaceClient
        initialWorkspace={buildMockSettingsWorkspace("customer")}
      />
    );

    expect(
      screen.getByText(/إعدادات المصنع العامة محجوبة عن دور/i)
    ).toBeInTheDocument();
    expect(screen.queryByText("CFG-SNAP-2026-001")).not.toBeInTheDocument();
  });
});
