import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { buildSeededCatalogStudioData } from "../prisma/seed-catalog-studio";
import { CatalogStudioClient } from "@/components/catalog-studio/CatalogStudioClient";
import {
  CATALOG_STUDIO_SCHEMA_VERSION,
  type CatalogStudioWorkspaceResponse,
  type CatalogVersionRecordDto,
  type CatalogAuditEventDto,
} from "@/domain/catalog-studio/types";

function buildMockCatalogWorkspace(): CatalogStudioWorkspaceResponse {
  const now = new Date("2026-11-25T09:00:00.000Z");
  const seeded = buildSeededCatalogStudioData(now);

  return {
    schemaVersion: CATALOG_STUDIO_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    role: "factory_manager",
    restrictedExternalRole: false,
    currentPublishedVersion: "CAT-V2",
    activeDraftCode: "DRAFT-CAT-V3",
    draftUpdatedAt: seeded.draftTime,
    draftUpdatedBy: seeded.fmName,
    publishedSnapshot: seeded.v2Snapshot,
    draftSnapshot: seeded.draftV3Snapshot,
    liveInventoryByMaterialId: {
      "MAT-FILM-SW01": {
        materialId: "MAT-FILM-SW01",
        code: "MAT-FILM-SW01",
        unit: "متر مربع",
        onHand: 165,
        reserved: 15,
        available: 150,
        incomingQty: 0,
        isDecorativeFilm: true,
        finishCode: "snow_white",
        inventoryThreshold: 20,
        stockStatus: "NORMAL",
        lastMovementAt: null,
      },
      "MAT-FILM-DW05": {
        materialId: "MAT-FILM-DW05",
        code: "MAT-FILM-DW05",
        unit: "متر مربع",
        onHand: 30,
        reserved: 24,
        available: 6,
        incomingQty: 60,
        isDecorativeFilm: true,
        finishCode: "dark_walnut",
        inventoryThreshold: 15,
        stockStatus: "LOW_STOCK",
        lastMovementAt: null,
      },
    },
    approvedOrderSnapshots: seeded.approvedOrderSnapshots,
    versions: seeded.versions.map((v) => ({
      versionCode: v.versionCode,
      previousVersionCode: v.previousVersionCode,
      status: v.status as CatalogVersionRecordDto["status"],
      summaryAr: v.summaryAr,
      changedItemsCount: v.changedItemsCount,
      diffSummary: v.diffSummaryJson as unknown as CatalogVersionRecordDto["diffSummary"],
      snapshot: v.snapshotJson as unknown as CatalogVersionRecordDto["snapshot"],
      publishedBy: v.publishedBy,
      publishedByRole: v.publishedByRole,
      publishedAt: v.publishedAt.toISOString(),
      source: "SEEDED",
    })),
    auditEvents: seeded.auditEvents.map((a) => ({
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
      details: null,
      source: "SEEDED",
      occurredAt: a.occurredAt.toISOString(),
    })),
  };
}

describe("SINDEAN Catalog Studio UI (Screen 16 — /catalog-studio)", () => {
  it("renders all 5 mandatory tabs, reference models FLAT/LINE-H/GLASS-S, prominent compatibility matrix, and frozen orders", async () => {
    const user = userEvent.setup();
    render(<CatalogStudioClient initialWorkspace={buildMockCatalogWorkspace()} />);

    // Heading & 5 mandatory tabs
    expect(screen.getByRole("heading", { name: /الكتالوج والمنتجات/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "الموديلات" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "الألوان" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "الأقفال" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "الحلوق والبراويز" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "المواد" })).toBeInTheDocument();

    // Reference models visible
    expect(screen.getAllByText("FLAT").length).toBeGreaterThan(0);
    expect(screen.getAllByText("LINE-H").length).toBeGreaterThan(0);
    expect(screen.getAllByText("GLASS-S").length).toBeGreaterThan(0);

    // Prominent Compatibility Matrix with GLASS-S x dark_walnut marked incompatible
    expect(
      screen.getByRole("button", {
        name: /خلية توافق GLASS-S مع جوز داكن: غير متوافق فنياً/i,
      })
    ).toBeInTheDocument();

    // Switch through Finishes and Materials tabs cleanly
    await user.click(screen.getByRole("tab", { name: "الألوان" }));
    expect(screen.getByText("أبيض ثلجي")).toBeInTheDocument();
    expect(screen.getByText("جوز داكن")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "المواد" }));
    expect(screen.getByText(/الفرق بين شاشة الكتالوج \(16\) وشاشة المخزون \(14\)/i)).toBeInTheDocument();
  });

  it("opens Product Preview & BOM Sandbox, validates 20-door benchmark and GLASS-S x dark_walnut blocker interactively", async () => {
    const user = userEvent.setup();
    render(<CatalogStudioClient initialWorkspace={buildMockCatalogWorkspace()} />);

    await user.click(screen.getByRole("button", { name: /معاينة الباب واختبار BOM/i }));
    expect(
      screen.getByRole("dialog", { name: /استوديو معاينة المنتج واختبار احتياج المواد/i })
    ).toBeInTheDocument();

    // Trigger 20-door benchmark preset
    await user.click(screen.getByRole("button", { name: /سيناريو 20 باباً/i }));
    expect(screen.getByText("108")).toBeInTheDocument(); // 100 + 8% waste architraves
    expect(screen.getByText("126")).toBeInTheDocument(); // 120 + 5% waste rubber
    expect(
      screen.getByText("التكوين صالح وفق قواعد المحاكاة الحالية.")
    ).toBeInTheDocument();

    // Trigger GLASS-S x dark_walnut blocker preset
    await user.click(
      screen.getByRole("button", { name: /اختبار مانع التوافق \(GLASS-S × جوز داكن\)/i })
    );
    expect(
      screen.getByText(/يوجد 1 مانع فني أو تعريفي يمنع اعتماد هذا التكوين/i)
    ).toBeInTheDocument();
  });

  it("opens Model Studio Drawer with 5-station routing, independent QC gate, and safe formula editor rejecting JS injection", async () => {
    const user = userEvent.setup();
    render(<CatalogStudioClient initialWorkspace={buildMockCatalogWorkspace()} />);

    // Open Routing sub-tab for FLAT
    const routeBtns = screen.getAllByRole("button", { name: "المسار" });
    await user.click(routeBtns[0]!);
    expect(screen.getByText(/فحص الجودة النهائي \(بوابة مستقلة\)/i)).toBeInTheDocument();
    expect(screen.getByText(/مقفل — إلزامي بعد التغليف/i)).toBeInTheDocument();

    // Move CUTTING up before CLADDING via keyboard button -> immediately shows dependency violation!
    await user.click(screen.getByRole("button", { name: /تحريك محطة القص لأعلى/i }));
    expect(
      screen.getByText(/مسار غير صالح — سيُمنع نشر الكتالوج/i)
    ).toBeInTheDocument();

    // Restore standard sequence
    await user.click(screen.getByRole("button", { name: /استعادة المسار القياسي/i }));
    expect(
      screen.getByText(/مسار التصنيع صالح ومطابق لقواعد التبعيات/i)
    ).toBeInTheDocument();

    // Switch to BOM Studio tab and test JS injection rejection
    await user.click(screen.getByRole("tab", { name: /قواعد قائمة المواد/i }));
    await user.click(screen.getByRole("button", { name: /إضافة قاعدة BOM جديدة/i }));
    const formulaInput = screen.getByPlaceholderText("door_count * 1");
    await user.clear(formulaInput);
    await user.type(formulaInput, "alert(1)");
    expect(
      screen.getByText(/صيغة غير مدعومة: المعرّف البرمجي/i)
    ).toBeInTheDocument();
  });
});
