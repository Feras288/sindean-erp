import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  buildSeededFrozenApprovedOrders,
  buildSeededHistoricalOperations,
  buildSeededRulesSnapshots,
} from "../prisma/seed-rules-studio";
import { RulesStudioClient } from "@/components/rules-studio/RulesStudioClient";
import { DEMO_FACTORY_WORKERS } from "@/domain/rules-studio/config";
import { computeRulesStudioDiff } from "@/domain/rules-studio/engine";
import {
  RULES_STUDIO_SCHEMA_VERSION,
  type RulesStudioWorkspaceResponse,
} from "@/domain/rules-studio/types";

function buildMockWorkspace(restricted = false): RulesStudioWorkspaceResponse {
  const { v1, v2, v3Draft, testCases, initialTestRun, catalogRef } =
    buildSeededRulesSnapshots();

  return {
    schemaVersion: RULES_STUDIO_SCHEMA_VERSION,
    generatedAt: "2026-11-25T09:00:00.000Z",
    role: restricted ? "customer" : "factory_manager",
    restrictedExternalRole: restricted,
    currentPublishedVersion: "RULES-V2",
    activeDraftCode: "RULES-V3-DRAFT",
    draftRevision: 1,
    draftUpdatedAt: "2026-11-24T13:30:00.000Z",
    draftUpdatedBy: "م. عبدالكريم السديري",
    publishedSnapshot: restricted
      ? { ...v2, rules: [], stationConfigurations: [], defectReasons: [] }
      : v2,
    draftSnapshot: restricted
      ? { ...v3Draft, rules: [], stationConfigurations: [], defectReasons: [] }
      : v3Draft,
    testCases: restricted ? [] : testCases,
    lastTestRun: restricted ? null : initialTestRun,
    testRunHistory: restricted ? [] : [initialTestRun],
    workersDirectory: restricted ? [] : DEMO_FACTORY_WORKERS,
    catalogRef,
    approvedOrderSnapshots: restricted ? [] : buildSeededFrozenApprovedOrders(),
    historicalOperations: restricted ? [] : buildSeededHistoricalOperations(),
    versions: restricted
      ? []
      : [
          {
            versionCode: "RULES-V2",
            previousVersionCode: "RULES-V1",
            linkedCatalogVersion: "CAT-V2",
            status: "PUBLISHED",
            summaryAr: "إصدار القواعد المنشور الحالي",
            changedItemsCount: computeRulesStudioDiff(v1, v2, catalogRef).totalChanges,
            diffSummary: computeRulesStudioDiff(v1, v2, catalogRef),
            snapshot: v2,
            validationSummary: {
              blockingIssuesCount: 0,
              warningIssuesCount: 0,
              conflictsCount: 0,
            },
            testRunReference: {
              runId: initialTestRun.runId,
              executedAt: initialTestRun.executedAt,
              passedCount: initialTestRun.passedCount,
              totalCount: initialTestRun.totalCount,
              mandatoryFailedCount: 0,
            },
            publishedBy: "م. عبدالكريم السديري",
            publishedByRole: "factory_manager",
            publishedAt: "2026-11-18T09:00:00.000Z",
            source: "SEEDED",
          },
          {
            versionCode: "RULES-V1",
            previousVersionCode: null,
            linkedCatalogVersion: "CAT-V1",
            status: "SUPERSEDED",
            summaryAr: "الإصدار التأسيسي الأول",
            changedItemsCount: v1.rules.length,
            diffSummary: computeRulesStudioDiff(v1, v1, catalogRef),
            snapshot: v1,
            validationSummary: {
              blockingIssuesCount: 0,
              warningIssuesCount: 0,
              conflictsCount: 0,
            },
            testRunReference: null,
            publishedBy: "م. عبدالكريم السديري",
            publishedByRole: "factory_manager",
            publishedAt: "2026-10-05T08:00:00.000Z",
            source: "SEEDED",
          },
        ],
    auditEvents: [],
  };
}

describe("SINDEAN Screen 17 Rules & Stations Studio — React UI Tests", () => {
  it("renders Rules Registry, Visual No-Code Rule Builder with live message preview, Sandbox BOM/Pricing/Compatibility, Version Compare, and Stations Studio", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true, workspace: buildMockWorkspace(false) }), {
        status: 200,
      })
    );

    render(<RulesStudioClient initialWorkspace={buildMockWorkspace(false)} />);

    // 1. Header & KPIs
    expect(screen.getByText("محرر القواعد والمحطات")).toBeInTheDocument();
    expect(screen.getByTestId("kpi-published-version")).toHaveTextContent("RULES-V2");
    expect(screen.getByTestId("rule-row-R-CMP-01")).toBeInTheDocument();
    expect(screen.getByTestId("rule-row-R-RNG-01")).toBeInTheDocument();

    // 2. Search filter works live
    await user.type(screen.getByTestId("rules-search-input"), "R-CMP-01");
    expect(screen.getByTestId("rules-result-count")).toHaveTextContent("1 من");
    await user.clear(screen.getByTestId("rules-search-input"));

    // 3. Open Visual No-Code Rule Builder on R-CMP-01 & verify live customer message preview (Scenario 2)
    await user.click(screen.getByTestId("edit-rule-R-CMP-01"));
    const builder = screen.getByTestId("visual-rule-builder-modal");
    const msgInput = within(builder).getByTestId("rule-message-textarea");
    fireEvent.change(msgInput, {
      target: { value: "لا يمكن دمج {{finishName}} مع {{modelName}} نهائياً." },
    });
    expect(within(builder).getByTestId("customer-message-preview-box")).toHaveTextContent(
      "جوز داكن"
    );
    // Close modal via Cancel button (handles unsaved changes dialog)
    await user.click(within(builder).getByRole("button", { name: "إلغاء" }));
    await user.click(within(builder).getByRole("button", { name: "إلغاء التغييرات" }));

    // 4. Switch to Sandbox & Tests tab -> test Compatibility Blocker, 975 SAR Pricing, and 20-Door BOM!
    await user.click(screen.getByTestId("tab-sandbox_tests"));
    expect(screen.getByTestId("sandbox-unit-pretax")).toHaveTextContent("975.00 ر.س");

    await user.click(screen.getByTestId("sandbox-preset-blocked_glass_walnut"));
    expect(screen.getByTestId("sandbox-overall-status")).toHaveTextContent("التكوين مرفوض");
    expect(screen.getByTestId("sandbox-rule-R-CMP-01")).toHaveTextContent("جوز داكن");

    await user.click(screen.getByTestId("sandbox-preset-bom_20_doors"));
    expect(screen.getByTestId("sandbox-bom-MAT-ARCH-001")).toHaveTextContent("108");
    expect(screen.getByTestId("sandbox-bom-MAT-RUBBER-001")).toHaveTextContent("126");

    // 5. Switch to Stations tab -> verify 5 canonical stations, locked QC gate, 4h stale policy, distinct defect stations, and frozen ORD-2026-0042!
    await user.click(screen.getByTestId("tab-stations"));
    expect(screen.getByTestId("station-card-CLADDING")).toBeInTheDocument();
    expect(screen.getByTestId("station-card-CUTTING")).toBeInTheDocument();
    expect(screen.getByTestId("station-card-PACKAGING")).toBeInTheDocument();
    expect(screen.getByTestId("locked-qc-gate-card")).toHaveTextContent("ليست محطة إنتاج سادسة");
    expect(screen.getByTestId("stale-global-hours-input")).toHaveValue(4);
    expect(screen.getByTestId("defect-reason-row-FIN_SURFACE_DAMAGE")).toHaveTextContent(
      "مسار عودة منفصل"
    );
    expect(screen.getByTestId("frozen-order-ORD-2026-0042")).toHaveTextContent(
      "26,024.50 ر.س"
    );

    // 6. Open Version Comparison modal -> shows before/after diff
    await user.click(screen.getByTestId("open-compare-versions-btn"));
    const cmpModal = screen.getByTestId("version-compare-modal");
    expect(within(cmpModal).getByTestId("diff-entry-R-RNG-04")).toBeInTheDocument();
  });

  it("renders strict RBAC restriction panel when server returns restrictedExternalRole=true", () => {
    render(<RulesStudioClient initialWorkspace={buildMockWorkspace(true)} />);
    expect(screen.getByTestId("restricted-role-view")).toHaveTextContent("وصول مقيد");
    expect(screen.queryByTestId("rules-registry-tab")).not.toBeInTheDocument();
  });
});
