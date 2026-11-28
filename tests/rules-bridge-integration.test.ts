import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as GET_BOOTSTRAP } from "@/app/api/configurator/bootstrap/route";
import { GET as GET_QUALITY } from "@/app/api/quality/route";
import { POST as POST_QUALITY } from "@/app/api/quality/actions/route";
import { GET as GET_RULES } from "@/app/api/rules-studio/route";
import { POST as POST_RULES } from "@/app/api/rules-studio/actions/route";
import { DEFAULT_DOOR_CONFIG } from "@/domain/cpq/config";
import type { PublishedCatalogRuntimeContext } from "@/domain/cpq/published-catalog-bridge";
import type { CpqOrderLine } from "@/domain/cpq/types";
import { validateOrderLine } from "@/domain/cpq/validator";
import type { QualityWorkspaceResponse } from "@/domain/quality/types";
import type { PublishedRulesRuntimeContext } from "@/domain/rules-studio/published-rules-bridge";
import type {
  BusinessRule,
  QualityDefectReasonConfig,
  RulesStudioWorkspaceResponse,
} from "@/domain/rules-studio/types";
import { prisma } from "@/lib/db/prisma";

function postRules(body: Record<string, unknown>) {
  return POST_RULES(
    new Request("http://localhost/api/rules-studio/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

function postQuality(body: Record<string, unknown>) {
  return POST_QUALITY(
    new Request("http://localhost/api/quality/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Live Published Rules Bridge (Screen 17 -> Screen 03 Configurator & Screen 12 Quality)", () => {
  beforeAll(async () => {
    await postRules({ action: "RESET_DEMO_DATA", role: "factory_manager" });
    await postQuality({ action: "RESET_DEMO_DATA", role: "production_manager" });
  });

  afterAll(async () => {
    await postRules({ action: "RESET_DEMO_DATA", role: "factory_manager" });
    await postQuality({ action: "RESET_DEMO_DATA", role: "production_manager" });
    await prisma.delayCenterConfig.updateMany({
      where: { id: "singleton" },
      data: { staleThresholdHours: 4 },
    });
  });

  it("isolates unpublished Screen 17 drafts from Screen 03 & Screen 12, then flows newly published RULES-V3 compatibility rule & defect reason live upon publish", async () => {
    // 1. Baseline: Configurator bootstrap & Quality workspace both reflect published RULES-V2
    const bootBeforeRes = await GET_BOOTSTRAP(
      new NextRequest("http://localhost/api/configurator/bootstrap")
    );
    expect(bootBeforeRes.status).toBe(200);
    const bootBefore = (await bootBeforeRes.json()) as {
      publishedCatalog: PublishedCatalogRuntimeContext | null;
      publishedRules: PublishedRulesRuntimeContext | null;
    };
    expect(bootBefore.publishedRules?.rulesVersion).toBe("RULES-V2");

    const lineLineHCharcoal: CpqOrderLine = {
      lineId: "LN-BRIDGE-01",
      quantity: 2,
      locationNote: "غرفة اجتماعات",
      notes: "",
      configuration: {
        ...DEFAULT_DOOR_CONFIG,
        model: "LINE-H",
        color: "charcoal_gray",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
      },
    };

    // Under RULES-V2, LINE-H + charcoal_gray has NO blocking compatibility error
    const msgsBefore = validateOrderLine(
      lineLineHCharcoal,
      bootBefore.publishedCatalog,
      bootBefore.publishedRules
    );
    expect(msgsBefore.filter((m) => m.severity === "blocking")).toHaveLength(0);

    // 2. Add a brand-new compatibility rule R-CMP-99 (LINE-H + charcoal_gray -> BLOCKER)
    // AND add a brand-new Quality defect reason CUSTOM_GLASS_SEAL + update DIM_WIDTH_MISMATCH return station IN DRAFT ONLY!
    const newCompatRule: BusinessRule = {
      ruleId: "rule-cmp-99-bridge",
      ruleCode: "R-CMP-99",
      nameAr: "منع مؤقت للخطوط الأفقية مع رمادي فحمي",
      descriptionAr: "قاعدة اختبار جسر القواعد المنشورة نحو شاشة التكوين 03.",
      ruleType: "COMPATIBILITY",
      severity: "BLOCKER",
      enabled: true,
      priority: 22,
      scope: "FINISH_OPTIONS",
      relatedModelCodes: ["LINE-H"],
      relatedStationCodes: ["CLADDING"],
      conditionTree: {
        kind: "group",
        groupId: "grp-cmp-99",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-cmp-99-m",
            field: "modelCode",
            operator: "eq",
            value: "LINE-H",
            dataType: "enum",
          },
          {
            kind: "condition",
            conditionId: "c-cmp-99-f",
            field: "finishCode",
            operator: "eq",
            value: "charcoal_gray",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "BLOCK_CONFIGURATION",
        affectedFields: ["finishCode", "modelCode"],
        parameters: {},
      },
      userMessageAr:
        "تنبيه منشور: لون {{finishName}} غير متاح حالياً مع موديل {{modelName}} بعرض {{widthMm}} مم.",
      version: "RULES-V3-DRAFT",
      historicallyPublished: false,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: new Date().toISOString(),
    };

    const addRuleRes = await postRules({
      action: "UPSERT_RULE",
      role: "factory_manager",
      rule: newCompatRule,
      isNew: true,
    });
    expect(addRuleRes.status).toBe(200);

    const newDefectReason: QualityDefectReasonConfig = {
      reasonId: "QDR-CUSTOM-GLASS",
      reasonCode: "CUSTOM_GLASS_SEAL",
      nameAr: "خلل تثبيت ربر الزجاج المصنفر",
      descriptionAr: "عيب مضاف من الشاشة 17 لاختبار المزامنة الحية مع شاشة الجودة 12.",
      checklistCategory: "finishing",
      suggestedResponsibleStationCode: "AUTO_LINE",
      suggestedReworkStartStationCode: "FRAMES",
      severityLevel: "HIGH",
      activeStatus: "ACTIVE",
      historicallyUsedCount: 0,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: new Date().toISOString(),
    };
    const addDefectRes = await postRules({
      action: "UPSERT_DEFECT_REASON",
      role: "factory_manager",
      defectReason: newDefectReason,
      isNew: true,
    });
    expect(addDefectRes.status).toBe(200);

    // Update DIM_WIDTH_MISMATCH rework start station in draft to CLADDING (separate from responsible CUTTING!)
    const draftWsRes = await GET_RULES(
      new Request("http://localhost/api/rules-studio?role=factory_manager")
    );
    const draftWs = (await draftWsRes.json()) as RulesStudioWorkspaceResponse;
    const dimReason = draftWs.draftSnapshot.defectReasons.find(
      (r) => r.reasonCode === "DIM_WIDTH_MISMATCH"
    )!;
    await postRules({
      action: "UPSERT_DEFECT_REASON",
      role: "factory_manager",
      defectReason: {
        ...dimReason,
        suggestedReworkStartStationCode: "CLADDING",
      },
    });

    // 3. STRICT DRAFT ISOLATION CHECK: Before publishing, NEITHER Screen 03 NOR Screen 12 sees draft edits!
    const bootWhileDraftRes = await GET_BOOTSTRAP(
      new NextRequest("http://localhost/api/configurator/bootstrap")
    );
    const bootWhileDraft = (await bootWhileDraftRes.json()) as {
      publishedCatalog: PublishedCatalogRuntimeContext | null;
      publishedRules: PublishedRulesRuntimeContext | null;
    };
    expect(bootWhileDraft.publishedRules?.rulesVersion).toBe("RULES-V2");
    expect(
      validateOrderLine(
        lineLineHCharcoal,
        bootWhileDraft.publishedCatalog,
        bootWhileDraft.publishedRules
      ).filter((m) => m.severity === "blocking")
    ).toHaveLength(0);

    const qualWhileDraftRes = await GET_QUALITY(
      new Request("http://localhost/api/quality?role=production_manager")
    );
    const qualWhileDraft = (await qualWhileDraftRes.json()) as QualityWorkspaceResponse;
    expect(qualWhileDraft.publishedRulesVersion).toBe("RULES-V2");
    expect(
      qualWhileDraft.defectReasonCatalog?.some(
        (d) => d.reasonCode === "CUSTOM_GLASS_SEAL"
      )
    ).toBe(false);

    // 4. Run mandatory test suite & Publish RULES-V3!
    const runRes = await postRules({
      action: "RUN_TEST_CASES",
      role: "factory_manager",
      target: "draft",
    });
    expect(runRes.status).toBe(200);
    const pubRes = await postRules({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      idempotencyKey: "BRIDGE-PUB-RULES-V3",
      summaryAr: "نشر القاعدة R-CMP-99 وسبب الجودة CUSTOM_GLASS_SEAL",
    });
    expect(pubRes.status).toBe(200);

    // 5. LIVE SCREEN 03 VERIFICATION: Configurator immediately enforces RULES-V3 & interpolates Arabic message!
    const bootAfterRes = await GET_BOOTSTRAP(
      new NextRequest("http://localhost/api/configurator/bootstrap")
    );
    const bootAfter = (await bootAfterRes.json()) as {
      publishedCatalog: PublishedCatalogRuntimeContext | null;
      publishedRules: PublishedRulesRuntimeContext | null;
    };
    expect(bootAfter.publishedRules?.rulesVersion).toBe("RULES-V3");

    const msgsAfter = validateOrderLine(
      lineLineHCharcoal,
      bootAfter.publishedCatalog,
      bootAfter.publishedRules
    );
    const rCmp99Msg = msgsAfter.find((m) => m.code === "PUBLISHED_RULE_R-CMP-99");
    expect(rCmp99Msg).toBeDefined();
    expect(rCmp99Msg!.severity).toBe("blocking");
    expect(rCmp99Msg!.reasonAr).toContain("رمادي فحمي");
    expect(rCmp99Msg!.reasonAr).toContain("900");

    // 6. LIVE SCREEN 12 VERIFICATION: Quality workspace reflects RULES-V3, new CUSTOM_GLASS_SEAL, updated DIM_WIDTH_MISMATCH, AND accepts failing a door with CUSTOM_GLASS_SEAL!
    const qualAfterRes = await GET_QUALITY(
      new Request("http://localhost/api/quality?role=production_manager")
    );
    const qualAfter = (await qualAfterRes.json()) as QualityWorkspaceResponse;
    expect(qualAfter.publishedRulesVersion).toBe("RULES-V3");

    const customGlassDef = qualAfter.defectReasonCatalog?.find(
      (d) => d.reasonCode === "CUSTOM_GLASS_SEAL"
    );
    expect(customGlassDef).toBeDefined();
    expect(customGlassDef!.suggestedResponsibleStation).toBe("AUTO_LINE");
    expect(customGlassDef!.suggestedReturnStation).toBe("FRAMES");

    const dimUpdated = qualAfter.defectReasonCatalog?.find(
      (d) => d.reasonCode === "DIM_WIDTH_MISMATCH"
    );
    expect(dimUpdated?.suggestedResponsibleStation).toBe("CUTTING");
    expect(dimUpdated?.suggestedReturnStation).toBe("CLADDING");

    // Start & fail inspection on eligible door DR-000531 using brand-new Screen 17 reason CUSTOM_GLASS_SEAL!
    const startRes = await postQuality({
      action: "START_INSPECTION",
      role: "production_manager",
      doorCode: "DR-000531",
    });
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as {
      inspection: { inspectionCode: string; checklist: Array<{ checkType: string; status: string }> };
    };
    const checklistFailFinishing = startJson.inspection.checklist.map((item) => ({
      ...item,
      status: item.checkType === "finishing" ? "FAIL" : "PASS",
    }));

    const failRes = await postQuality({
      action: "FAIL_INSPECTION",
      role: "production_manager",
      inspectionCode: startJson.inspection.inspectionCode,
      checklist: checklistFailFinishing,
      defects: [
        {
          checkType: "finishing",
          reasonCode: "CUSTOM_GLASS_SEAL",
          responsibleStation: "AUTO_LINE",
          returnStation: "FRAMES",
        },
      ],
      resolutionMode: "APPROVE_AND_ROUTE_REWORK",
      targetStation: "FRAMES",
      reworkReasonAr: "معالجة ربر الزجاج وفق سبب الجودة المنشور من الشاشة 17",
    });
    expect(failRes.status).toBe(200);
    const failJson = (await failRes.json()) as {
      workspace: QualityWorkspaceResponse;
    };
    expect(
      failJson.workspace.defects.some(
        (d) => d.doorCode === "DR-000531" && d.reasonCode === "CUSTOM_GLASS_SEAL"
      )
    ).toBe(true);
  });
});
