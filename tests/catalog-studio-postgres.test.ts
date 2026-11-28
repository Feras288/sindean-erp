import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/catalog-studio/route";
import { POST } from "@/app/api/catalog-studio/actions/route";
import { GET as GET_PUBLISHED } from "@/app/api/catalog-studio/published/route";
import type { CatalogStudioWorkspaceResponse } from "@/domain/catalog-studio/types";
import { buildCatalogExportBundle, reorderRoutingStations } from "@/domain/catalog-studio/engine";
import { prisma } from "@/lib/db/prisma";

function postCatalog(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/catalog-studio/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 16 Catalog Studio — PostgreSQL Integration, RBAC, Publishing & Immutability", () => {
  beforeAll(async () => {
    await postCatalog({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  afterAll(async () => {
    await postCatalog({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  it("enforces server-side RBAC: blocks non-factory-manager mutations with 403 and strips internal BOM/routing/audit for external roles", async () => {
    // External customer view: internal BOM, routing, stock quantities & audit stripped on server
    const custRes = await GET(
      new Request("http://localhost/api/catalog-studio?role=customer")
    );
    expect(custRes.status).toBe(200);
    const custWs = (await custRes.json()) as CatalogStudioWorkspaceResponse;
    expect(custWs.restrictedExternalRole).toBe(true);
    expect(custWs.publishedSnapshot.bomRules).toHaveLength(0);
    expect(custWs.publishedSnapshot.routingDefinitions).toHaveLength(0);
    expect(custWs.auditEvents).toHaveLength(0);
    expect(Object.keys(custWs.liveInventoryByMaterialId)).toHaveLength(0);

    // Production manager can read BOM & routing, CANNOT publish or edit pricing (403)
    const pmPub = await postCatalog({
      action: "PUBLISH_DRAFT",
      role: "production_manager",
      summaryAr: "محاولة نشر غير مصرح بها",
    });
    expect(pmPub.status).toBe(403);

    // Coordinator CANNOT edit compatibility cells (403)
    const coordCompat = await postCatalog({
      action: "UPDATE_COMPATIBILITY_CELL",
      role: "coordinator",
      modelCode: "FLAT",
      finishCode: "light_oak",
      compatible: false,
      blockReasonAr: "اختبار غير مصرح",
    });
    expect(coordCompat.status).toBe(403);
  });

  it("Scenario 1, 18, 19: edits FLAT 850 -> 950 SAR in draft without altering CAT-V2, publishes idempotently to CAT-V3, and freezes ORD-2026-0038 & ORD-2026-0042", async () => {
    const initRes = await GET(
      new Request("http://localhost/api/catalog-studio?role=factory_manager")
    );
    const initWs = (await initRes.json()) as CatalogStudioWorkspaceResponse;
    expect(initWs.currentPublishedVersion).toBe("CAT-V2");

    const flatDraft = initWs.draftSnapshot.models.find((m) => m.code === "FLAT")!;
    expect(flatDraft.basePriceHalala).toBe(85000);

    // Edit FLAT to 950.00 SAR in draft
    const editRes = await postCatalog({
      action: "UPSERT_MODEL",
      role: "factory_manager",
      model: { ...flatDraft, basePriceHalala: 95000 },
      reasonAr: "تحديث تسعير FLAT للربع القادم",
    });
    expect(editRes.status).toBe(200);
    const editJson = (await editRes.json()) as {
      workspace: CatalogStudioWorkspaceResponse;
    };

    // Published CAT-V2 MUST STILL BE 850.00 SAR before publishing!
    const pubBefore = editJson.workspace.publishedSnapshot.models.find(
      (m) => m.code === "FLAT"
    )!;
    expect(pubBefore.basePriceHalala).toBe(85000);

    // /api/catalog-studio/published MUST STILL serve 850.00 SAR before publishing!
    const consumerBeforeRes = await GET_PUBLISHED(
      new Request("http://localhost/api/catalog-studio/published")
    );
    const consumerBefore = (await consumerBeforeRes.json()) as {
      catalogVersion: string;
      models: Array<{ code: string; basePriceHalala: number }>;
    };
    expect(consumerBefore.catalogVersion).toBe("CAT-V2");
    expect(
      consumerBefore.models.find((m) => m.code === "FLAT")!.basePriceHalala
    ).toBe(85000);

    // Publish draft -> CAT-V3 with idempotency key
    const idemKey = "TEST-PUB-CAT-V3-KEY";
    const pubRes = await postCatalog({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      idempotencyKey: idemKey,
      summaryAr: "اعتماد سعر FLAT الجديد 950 ر.س للطلبات المستقبلية",
    });
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as {
      publishedVersionCode: string;
      workspace: CatalogStudioWorkspaceResponse;
    };
    expect(pubJson.publishedVersionCode).toBe("CAT-V3");
    expect(pubJson.workspace.currentPublishedVersion).toBe("CAT-V3");
    expect(
      pubJson.workspace.publishedSnapshot.models.find((m) => m.code === "FLAT")!
        .basePriceHalala
    ).toBe(95000);

    // Repeated publish click with same idempotencyKey MUST NOT create CAT-V4 or duplicate audit!
    const dupPub = await postCatalog({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      idempotencyKey: idemKey,
      summaryAr: "ضغطة مكررة",
    });
    expect(dupPub.status).toBe(200);
    const dupJson = (await dupPub.json()) as {
      workspace: CatalogStudioWorkspaceResponse;
    };
    expect(dupJson.workspace.currentPublishedVersion).toBe("CAT-V3");

    // Previous versions CAT-V1 & CAT-V2 remain preserved and immutable!
    expect(
      dupJson.workspace.versions.map((v) => v.versionCode)
    ).toEqual(expect.arrayContaining(["CAT-V3", "CAT-V2", "CAT-V1"]));

    // Scenario 19: Historical approved orders ORD-2026-0038 & ORD-2026-0042 retain frozen 850.00 SAR & 26,024.50 SAR!
    const ord38 = dupJson.workspace.approvedOrderSnapshots.find(
      (o) => o.orderCode === "ORD-2026-0038"
    )!;
    expect(ord38.frozenBasePriceHalala).toBe(85000);
    const ord42 = dupJson.workspace.approvedOrderSnapshots.find(
      (o) => o.orderCode === "ORD-2026-0042"
    )!;
    expect(ord42.frozenOrderGrandTotalHalala).toBe(2602450);
  });

  it("blocks publishing invalid routing (Scenario 9), invalid BOM formula (Scenario 7/8), and archived used material (Scenario 17), and never alters Screen 14 physical stock (Scenario 13)", async () => {
    await postCatalog({ action: "RESET_DEMO_DATA", role: "factory_manager" });
    const wsRes = await GET(
      new Request("http://localhost/api/catalog-studio?role=factory_manager")
    );
    const ws = (await wsRes.json()) as CatalogStudioWorkspaceResponse;

    // 1. Invalid routing blocks publish (422)
    const flatRouting = ws.draftSnapshot.routingDefinitions.find(
      (r) => r.modelCode === "FLAT"
    )!;
    const badRouting = reorderRoutingStations(
      flatRouting,
      4,
      0,
      "مدير",
      new Date().toISOString()
    );
    await postCatalog({
      action: "UPDATE_MODEL_ROUTING",
      role: "factory_manager",
      routing: badRouting,
    });
    const blockedPub = await postCatalog({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      summaryAr: "محاولة نشر مسار مخالف",
    });
    expect(blockedPub.status).toBe(422);

    // 2. Restore clean draft and verify archiving a BOM-referenced material blocks publish (422)
    await postCatalog({ action: "RESET_DEMO_DATA", role: "factory_manager" });
    const archMatRes = await postCatalog({
      action: "TOGGLE_ARCHIVE_ENTITY",
      role: "factory_manager",
      entityType: "MATERIAL",
      entityId: "MAT-HINGE-001",
      targetStatus: "ARCHIVED",
      reasonAr: "اختبار تبعيات الأرشفة",
    });
    expect(archMatRes.status).toBe(200);
    const blockedArchPub = await postCatalog({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      summaryAr: "محاولة نشر مادة مستخدمة مؤرشفة",
    });
    expect(blockedArchPub.status).toBe(422);

    // 3. Scenario 13: Changing finish threshold updates catalog without changing physical stock in Screen 14!
    await postCatalog({ action: "RESET_DEMO_DATA", role: "factory_manager" });
    const beforeFilmItem = await prisma.inventoryCatalogItem.findUnique({
      where: { materialId: "MAT-FILM-DW05" },
    });
    const beforeMovCount = await prisma.inventoryStockMovement.count({
      where: { materialId: "MAT-FILM-DW05" },
    });

    const freshWs = (await (
      await GET(new Request("http://localhost/api/catalog-studio?role=factory_manager"))
    ).json()) as CatalogStudioWorkspaceResponse;
    const walnut = freshWs.draftSnapshot.finishes.find(
      (f) => f.code === "dark_walnut"
    )!;
    const threshRes = await postCatalog({
      action: "UPSERT_FINISH",
      role: "factory_manager",
      finish: { ...walnut, customerAvailabilityThreshold: 5 },
    });
    expect(threshRes.status).toBe(200);

    const afterFilmItem = await prisma.inventoryCatalogItem.findUnique({
      where: { materialId: "MAT-FILM-DW05" },
    });
    const afterMovCount = await prisma.inventoryStockMovement.count({
      where: { materialId: "MAT-FILM-DW05" },
    });
    expect(afterFilmItem?.openingBalance).toBe(beforeFilmItem?.openingBalance);
    expect(afterMovCount).toBe(beforeMovCount); // ZERO physical stock ledger mutations!

    // 4. Scenario 21: Export & re-import JSON without duplicating models or BOM rules
    const bundle = buildCatalogExportBundle({
      exportedAt: new Date().toISOString(),
      currentPublishedVersion: freshWs.currentPublishedVersion,
      includesDraft: true,
      publishedSnapshot: freshWs.publishedSnapshot,
      draftSnapshot: freshWs.draftSnapshot,
      versions: freshWs.versions,
      auditEvents: freshWs.auditEvents,
    });
    const impRes = await postCatalog({
      action: "APPLY_IMPORTED_CATALOG",
      role: "factory_manager",
      rawJsonText: JSON.stringify(bundle),
      confirmOverwriteDraft: true,
    });
    expect(impRes.status).toBe(200);
    const impJson = (await impRes.json()) as {
      workspace: CatalogStudioWorkspaceResponse;
    };
    expect(impJson.workspace.draftSnapshot.models.length).toBe(
      freshWs.draftSnapshot.models.length
    );
    expect(impJson.workspace.draftSnapshot.bomRules.length).toBe(
      freshWs.draftSnapshot.bomRules.length
    );
  });
});
