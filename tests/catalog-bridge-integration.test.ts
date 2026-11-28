import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as GET_CATALOG } from "@/app/api/catalog-studio/route";
import { POST as POST_CATALOG } from "@/app/api/catalog-studio/actions/route";
import { GET as GET_CONFIGURATOR_BOOTSTRAP } from "@/app/api/configurator/bootstrap/route";
import { GET as GET_APPROVAL } from "@/app/api/approval/route";
import { POST as POST_APPROVAL } from "@/app/api/approval/actions/route";
import type { CatalogStudioWorkspaceResponse } from "@/domain/catalog-studio/types";
import type { PublishedCatalogRuntimeContext } from "@/domain/cpq/published-catalog-bridge";
import { DEFAULT_DOOR_CONFIG } from "@/domain/cpq/config";
import { evaluateOrderLine } from "@/domain/cpq/pricing-bom";
import { calculateOrderBomAndAvailability } from "@/domain/approval/engine";
import type { ApprovalOrderDto, ApprovalWorkspaceResponse } from "@/domain/approval/types";

function postCatalog(body: Record<string, unknown>) {
  return POST_CATALOG(
    new Request("http://localhost/api/catalog-studio/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

function postApproval(body: Record<string, unknown>) {
  return POST_APPROVAL(
    new Request("http://localhost/api/approval/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Published Catalog Live Bridge (16-catalog -> 03-configurator -> 07-approval)", () => {
  beforeAll(async () => {
    await postCatalog({ action: "RESET_DEMO_DATA", role: "factory_manager" });
    await postApproval({ action: "RESET_APPROVAL_DEMO", role: "factory_manager" });
  });

  afterAll(async () => {
    await postCatalog({ action: "RESET_DEMO_DATA", role: "factory_manager" });
    await postApproval({ action: "RESET_APPROVAL_DEMO", role: "factory_manager" });
  });

  it("propagates published price, compatibility & BOM formula updates live to Screen 03 & Screen 07, blocks unpublished draft leakage, and freezes catalogVersion on approved orders", async () => {
    // 1. Load initial Catalog Studio workspace (CAT-V2)
    const wsRes = await GET_CATALOG(
      new Request("http://localhost/api/catalog-studio?role=factory_manager")
    );
    const ws = (await wsRes.json()) as CatalogStudioWorkspaceResponse;
    expect(ws.currentPublishedVersion).toBe("CAT-V2");

    // 2. Edit in DRAFT (unpublished):
    //    - FLAT base price: 850 SAR -> 990 SAR
    //    - FLAT x charcoal_gray compatibility -> FALSE
    //    - Hinges BOM rule (BOM-HNG-01): door_count * 4 -> door_count * 5
    const flatModel = ws.draftSnapshot.models.find((m) => m.code === "FLAT")!;
    const hingeRule = ws.draftSnapshot.bomRules.find((r) => r.code === "BOM-HNG-01")!;

    expect(
      (
        await postCatalog({
          action: "UPSERT_MODEL",
          role: "factory_manager",
          model: { ...flatModel, basePriceHalala: 99000 },
        })
      ).status
    ).toBe(200);

    expect(
      (
        await postCatalog({
          action: "UPDATE_COMPATIBILITY_CELL",
          role: "factory_manager",
          modelCode: "FLAT",
          finishCode: "charcoal_gray",
          compatible: false,
          blockReasonAr: "إيقاف مؤقت لتوافق FLAT مع الرمادي الفحمي ضمن إصدار الاختبار",
        })
      ).status
    ).toBe(200);

    expect(
      (
        await postCatalog({
          action: "UPSERT_BOM_RULE",
          role: "factory_manager",
          rule: { ...hingeRule, formula: "door_count * 5" },
        })
      ).status
    ).toBe(200);

    // 3. STRICT DRAFT ISOLATION: Before Publish, Screen 03 & Screen 07 MUST STILL see CAT-V2 (FLAT=850 SAR, 4 hinges/door, FLAT x charcoal_gray compatible)!
    const bootBeforeRes = await GET_CONFIGURATOR_BOOTSTRAP(
      new NextRequest("http://localhost/api/configurator/bootstrap")
    );
    expect(bootBeforeRes.status).toBe(200);
    const bootBefore = (await bootBeforeRes.json()) as {
      publishedCatalog: PublishedCatalogRuntimeContext;
    };
    expect(bootBefore.publishedCatalog.catalogVersion).toBe("CAT-V2");
    expect(bootBefore.publishedCatalog.modelsByCode.FLAT!.basePriceHalala).toBe(85000);
    expect(
      bootBefore.publishedCatalog.compatibilityByPair["FLAT::charcoal_gray"]!.compatible
    ).toBe(true);

    // 4. PUBLISH DRAFT -> CAT-V3!
    const pubRes = await postCatalog({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      idempotencyKey: "BRIDGE-TEST-PUB-CAT-V3",
      summaryAr: "اعتماد تسعير FLAT 990 ر.س و 5 مفصلات للباب وتحديث التوافق",
    });
    expect(pubRes.status).toBe(200);

    // 5. Screen 03 Configurator Bootstrap IMMEDIATELY reflects CAT-V3 live!
    const bootAfterRes = await GET_CONFIGURATOR_BOOTSTRAP(
      new NextRequest("http://localhost/api/configurator/bootstrap")
    );
    expect(bootAfterRes.status).toBe(200);
    const bootAfter = (await bootAfterRes.json()) as {
      publishedCatalog: PublishedCatalogRuntimeContext;
    };
    expect(bootAfter.publishedCatalog.catalogVersion).toBe("CAT-V3");
    expect(bootAfter.publishedCatalog.modelsByCode.FLAT!.basePriceHalala).toBe(99000);

    // Evaluate a Screen 03 FLAT + charcoal_gray line under live CAT-V3:
    // - Uses 990 SAR base price!
    // - Flags MODEL_COLOR_INCOMPATIBLE blocking error from CAT-V3!
    const lineEval = evaluateOrderLine(
      {
        lineId: "LN-LIVE-01",
        quantity: 2,
        locationNote: "اختبار الجسر الحي",
        notes: "",
        configuration: {
          ...DEFAULT_DOOR_CONFIG,
          model: "FLAT",
          color: "charcoal_gray",
        },
      },
      bootAfter.publishedCatalog
    );
    expect(lineEval.pricing.modelBaseHalala).toBe(99000);
    expect(lineEval.blockingCount).toBe(1);
    expect(
      lineEval.messages.some((m) => m.code === "MODEL_COLOR_INCOMPATIBLE")
    ).toBe(true);

    // 6. Screen 07 Approval Workspace IMMEDIATELY reflects CAT-V3 BOM formula (5 hinges/door!)
    const aprWsRes = await GET_APPROVAL(
      new Request("http://localhost/api/approval?role=factory_manager")
    );
    const aprWs = (await aprWsRes.json()) as ApprovalWorkspaceResponse;
    expect(aprWs.publishedCatalog?.catalogVersion).toBe("CAT-V3");

    const ord51 = aprWs.orders.find((o) => o.orderCode === "ORD-2026-0051")!;
    const liveBom51 = calculateOrderBomAndAvailability(
      ord51.lines,
      aprWs.materialStocks,
      undefined,
      aprWs.publishedCatalog
    );
    // 20 doors * 5 hinges/door = 100 hinges (was 80 under CAT-V2)!
    const hingesReq = liveBom51.requirements.find(
      (r) => r.materialCode === "MAT-HINGE-HD"
    )!;
    expect(hingesReq.baseQuantity).toBe(100);
    expect(hingesReq.totalRequired).toBe(100);

    // 7. Approve ORD-2026-0054 under CAT-V3 -> freezes catalogVersion === "CAT-V3" inside ApprovalSpecSnapshot!
    const approve54Res = await postApproval({
      action: "APPROVE_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0054",
      warningsAcknowledged: true,
    });
    expect(approve54Res.status).toBe(200);
    const approve54Json = (await approve54Res.json()) as {
      affectedOrder: ApprovalOrderDto;
    };
    expect(approve54Json.affectedOrder.status).toBe("APPROVED");
    expect(approve54Json.affectedOrder.approvedSnapshot?.catalogVersion).toBe("CAT-V3");
    expect(approve54Json.affectedOrder.approvedSnapshot?.bomCatalogVersion).toBe("CAT-V3");
    expect(approve54Json.affectedOrder.approvedSnapshot?.routingVersion).toBe("RT-V1");
  });
});
