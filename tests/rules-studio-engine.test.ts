import { describe, expect, it } from "vitest";
import { buildSeededRulesSnapshots } from "../prisma/seed-rules-studio";
import {
  buildRulesExportBundle,
  computeRulesStudioDiff,
  detectRuleConflictsAndValidationErrors,
  evaluatePublishGate,
  evaluateRulesForConfig,
  interpolateRuleMessage,
  reorderStationConfigurations,
  runRuleTestCases,
  validateRulesImportJson,
  validateStationSequence,
} from "@/domain/rules-studio/engine";
import type { BusinessRule } from "@/domain/rules-studio/types";

describe("SINDEAN Screen 17 Rules Studio — Core Engine, Explainability, Conflicts & Tests", () => {
  it("Scenarios 3, 4, 5, 6: evaluates compatibility, numeric boundaries (off-by-one safe), missing data, and Blocker > Warning precedence", () => {
    const { v2, catalogRef } = buildSeededRulesSnapshots();

    // Scenario 3: GLASS-S + dark_walnut -> BLOCKER R-CMP-01 + INFO R-CMP-02 (Info never overrides Blocker!)
    const blockedCompat = evaluateRulesForConfig(
      v2,
      {
        modelCode: "GLASS-S",
        finishCode: "dark_walnut",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        openingDirection: "right_push",
        lockCode: "LOCK-STD",
        frameCode: "FRM-STD",
        architraveCode: "TRM-BOTH",
        doorCount: 1,
      },
      catalogRef
    );
    expect(blockedCompat.overallStatus).toBe("BLOCKED");
    expect(blockedCompat.isValidConfiguration).toBe(false);
    expect(blockedCompat.blockers.map((b) => b.ruleCode)).toContain("R-CMP-01");
    expect(blockedCompat.infos.map((i) => i.ruleCode)).toContain("R-CMP-02");
    expect(blockedCompat.blockers[0]!.explanationAr).toContain("GLASS-S");
    expect(blockedCompat.blockers[0]!.explanationAr).toContain("جوز داكن");

    // Scenario 4: GLASS-S + snow_white -> VALID, R-CMP-01 NOT triggered
    const validCompat = evaluateRulesForConfig(
      v2,
      {
        modelCode: "GLASS-S",
        finishCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        openingDirection: "left_pull",
        lockCode: "LOCK-STD",
        frameCode: "FRM-STD",
        architraveCode: "TRM-BOTH",
        doorCount: 1,
      },
      catalogRef
    );
    expect(validCompat.overallStatus).toBe("VALID");
    expect(validCompat.blockers).toHaveLength(0);
    expect(validCompat.notTriggeredRules.map((r) => r.ruleCode)).toContain("R-CMP-01");

    // Scenario 5 & 6: Exact numeric boundary checks (600, 1200 accepted; 599, 1201, 1300 blocked)
    for (const badW of [599, 1201, 1300]) {
      const res = evaluateRulesForConfig(
        v2,
        {
          modelCode: "FLAT",
          finishCode: "snow_white",
          widthMm: badW,
          heightMm: 2100,
          wallThicknessMm: 150,
          openingDirection: "right_push",
          lockCode: "LOCK-STD",
          frameCode: "FRM-STD",
          architraveCode: "TRM-BOTH",
          doorCount: 1,
        },
        catalogRef
      );
      expect(res.overallStatus).toBe("BLOCKED");
      expect(res.blockers.map((b) => b.ruleCode)).toContain("R-RNG-01");
    }

    const exact1200 = evaluateRulesForConfig(
      v2,
      {
        modelCode: "FLAT",
        finishCode: "snow_white",
        widthMm: 1200,
        heightMm: 2100,
        wallThicknessMm: 150,
        openingDirection: "right_push",
        lockCode: "LOCK-STD",
        frameCode: "FRM-STD",
        architraveCode: "TRM-BOTH",
        doorCount: 1,
      },
      catalogRef
    );
    expect(exact1200.blockers).toHaveLength(0);
    expect(exact1200.overallStatus).toBe("WARNING");
    expect(exact1200.warnings.map((w) => w.ruleCode)).toContain("R-RNG-04");

    // Missing finish data -> CANNOT_EVALUATE with Arabic reason (Section 20)
    const missingFinish = evaluateRulesForConfig(
      v2,
      {
        modelCode: "GLASS-S",
        finishCode: "",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        openingDirection: "right_push",
        lockCode: "LOCK-STD",
        frameCode: "FRM-STD",
        architraveCode: "TRM-BOTH",
        doorCount: 1,
      },
      catalogRef
    );
    const cmpEval = missingFinish.cannotEvaluateRules.find(
      (r) => r.ruleCode === "R-CMP-01"
    );
    expect(cmpEval).toBeDefined();
    expect(cmpEval!.explanationAr).toContain("لم تُحدد بعد");
  });

  it("Scenario 2: dynamically interpolates Arabic customer message and blocks unsafe HTML/script tags", () => {
    const { catalogRef } = buildSeededRulesSnapshots();
    const rendered = interpolateRuleMessage(
      "لون {{finishName}} غير متوافق مع موديل {{modelName}} بعرض {{widthMm}} مم.",
      { modelCode: "GLASS-S", finishCode: "dark_walnut", widthMm: 900 },
      catalogRef
    );
    expect(rendered).toContain("جوز داكن");
    expect(rendered).toContain("900");
    expect(rendered).not.toContain("{{");

    const sanitized = interpolateRuleMessage(
      "<script>alert(1)</script>رسالة آمنة",
      { modelCode: "FLAT" },
      catalogRef
    );
    expect(sanitized).not.toContain("<script>");
  });

  it("Scenario 10 & 11: calculates exact 20-door BOM (20 / 80 / 108 / 126) without double waste & exact 975 SAR pre-tax pricing", () => {
    const { v2, catalogRef } = buildSeededRulesSnapshots();

    // 20-door BOM
    const bom20 = evaluateRulesForConfig(
      v2,
      {
        modelCode: "FLAT",
        finishCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        openingDirection: "right_push",
        lockCode: "LOCK-STD",
        frameCode: "FRM-STD",
        architraveCode: "TRM-BOTH",
        doorCount: 20,
      },
      catalogRef
    );
    const qtyByMat = Object.fromEntries(
      bom20.bomItems.map((b) => [b.materialId, b.totalQty])
    );
    expect(qtyByMat["MAT-LOCK-001"]).toBe(20);
    expect(qtyByMat["MAT-HINGE-001"]).toBe(80);
    expect(qtyByMat["MAT-ARCH-001"]).toBe(108); // 100 + 8% waste once
    expect(qtyByMat["MAT-RUBBER-001"]).toBe(126); // 120 + 5% waste once

    // Anti-double-waste verification when formula already uses waste_rate
    const v2DoubleWasteCheck = structuredClone(v2);
    const archRule = v2DoubleWasteCheck.rules.find((r) => r.ruleCode === "R-MAT-03")!;
    archRule.actionDefinition.parameters.formula = "5 * door_count * (1 + waste_rate)";
    const bomAntiDouble = evaluateRulesForConfig(
      v2DoubleWasteCheck,
      {
        modelCode: "FLAT",
        finishCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        openingDirection: "right_push",
        lockCode: "LOCK-STD",
        frameCode: "FRM-STD",
        architraveCode: "TRM-BOTH",
        doorCount: 20,
      },
      catalogRef
    );
    expect(
      bomAntiDouble.bomItems.find((b) => b.materialId === "MAT-ARCH-001")!.totalQty
    ).toBe(108); // STILL 108, NEVER 117!

    // Pricing: FLAT (850) + light_oak (+80) + LOCK-SPEC (+45) = 975.00 SAR (97,500 halala) pre-tax
    const prc = evaluateRulesForConfig(
      v2,
      {
        modelCode: "FLAT",
        finishCode: "light_oak",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        openingDirection: "right_push",
        lockCode: "LOCK-SPEC",
        frameCode: "FRM-STD",
        architraveCode: "TRM-BOTH",
        doorCount: 1,
      },
      catalogRef
    );
    expect(prc.pricing.modelBaseHalala).toBe(85000);
    expect(prc.pricing.unitSubtotalBeforeVatHalala).toBe(97500);
    expect(prc.pricing.vatHalala).toBe(14625); // 15% VAT once
    expect(prc.pricing.grandTotalHalala).toBe(112125);
  });

  it("Scenario 7, 8, 9, 12, 13: detects pricing conflicts, invalid routing, failed mandatory tests, and stale test runs to block Publish Gate", () => {
    const { v2, v3Draft, testCases, initialTestRun, catalogRef } =
      buildSeededRulesSnapshots();

    // Baseline seeded draft rev #1 has all 19 tests passing -> Publish Gate passes!
    expect(initialTestRun.failedCount).toBe(0);
    const gateOk = evaluatePublishGate({
      publishedSnapshot: v2,
      draftSnapshot: v3Draft,
      draftRevision: 1,
      lastTestRun: initialTestRun,
      testCases,
      catalogRef,
      role: "factory_manager",
    });
    expect(gateOk.canPublish).toBe(true);

    // Scenario 9: Modify draft (bump draftRevision to 2) without re-running tests -> Publish Gate BLOCKED!
    const gateStale = evaluatePublishGate({
      publishedSnapshot: v2,
      draftSnapshot: v3Draft,
      draftRevision: 2,
      lastTestRun: initialTestRun,
      testCases,
      catalogRef,
      role: "factory_manager",
    });
    expect(gateStale.canPublish).toBe(false);
    expect(gateStale.testRunIsCurrentForDraft).toBe(false);
    expect(gateStale.blockingReasonsAr.join(" ")).toContain(
      "تغيرت المسودة بعد آخر اختبار"
    );

    // Scenario 7 & 8: Disable R-CMP-01 -> Test TEST-CMP-001 FAILS + Catalog 16 mismatch conflict!
    const brokenDraft = structuredClone(v3Draft);
    brokenDraft.rules.find((r) => r.ruleCode === "R-CMP-01")!.enabled = false;
    const failedRun = runRuleTestCases({
      testCases,
      snapshot: brokenDraft,
      draftRevision: 2,
      catalogRef,
      executedBy: "م. عبدالكريم السديري",
    });
    const cmpTest = failedRun.results.find((r) => r.testId === "TEST-CMP-001")!;
    expect(cmpTest.status).toBe("FAILED");
    expect(cmpTest.failureReasonsAr.join(" ")).toContain("R-CMP-01");
    expect(failedRun.mandatoryFailedCount).toBeGreaterThan(0);

    const gateFailed = evaluatePublishGate({
      publishedSnapshot: v2,
      draftSnapshot: brokenDraft,
      draftRevision: 2,
      lastTestRun: failedRun,
      testCases,
      catalogRef,
      role: "factory_manager",
    });
    expect(gateFailed.canPublish).toBe(false);
    const catalogConflict = detectRuleConflictsAndValidationErrors(
      brokenDraft,
      catalogRef
    ).find((c) => c.category === "CATALOG_MISMATCH");
    expect(catalogConflict).toBeDefined();

    // Scenario 12: Duplicate Pricing Rule on same slot & condition -> detected & never silently double-charged!
    const dupPriceDraft = structuredClone(v3Draft);
    const prc01 = dupPriceDraft.rules.find((r) => r.ruleCode === "R-PRC-01")!;
    const dupPrc: BusinessRule = {
      ...structuredClone(prc01),
      ruleId: "rule-prc-dup",
      ruleCode: "R-PRC-99",
      nameAr: "إضافة مكررة للون بلوط فاتح",
    };
    dupPriceDraft.rules.push(dupPrc);
    const prcConflicts = detectRuleConflictsAndValidationErrors(
      dupPriceDraft,
      catalogRef
    );
    expect(prcConflicts.some((c) => c.category === "PRICING_CONFLICT")).toBe(true);

    const prcEval = evaluateRulesForConfig(
      dupPriceDraft,
      {
        modelCode: "FLAT",
        finishCode: "light_oak",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        openingDirection: "right_push",
        lockCode: "LOCK-SPEC",
        frameCode: "FRM-STD",
        architraveCode: "TRM-BOTH",
        doorCount: 1,
      },
      catalogRef
    );
    expect(prcEval.pricing.pricingConflicts.length).toBeGreaterThan(0);
    // Did NOT silently double-charge +80 SAR twice!
    expect(prcEval.pricing.unitSubtotalBeforeVatHalala).toBe(97500);

    // Scenario 13: Invalid station routing order (PACKAGING before CUTTING) -> blocked!
    const badStations = reorderStationConfigurations(
      v3Draft.stationConfigurations,
      4, // PACKAGING
      0, // move to index 0
      "م. عبدالكريم السديري",
      new Date().toISOString()
    );
    const stCheck = validateStationSequence(badStations);
    expect(stCheck.isValid).toBe(false);
    expect(stCheck.violatingStations).toContain("PACKAGING");

    // Reject unsafe JS formula in BOM rule (zero eval/new Function security!)
    const unsafeBomDraft = structuredClone(v3Draft);
    unsafeBomDraft.rules.find((r) => r.ruleCode === "R-MAT-01")!.actionDefinition.parameters.formula =
      "eval('1+1')";
    const unsafeConflicts = detectRuleConflictsAndValidationErrors(
      unsafeBomDraft,
      catalogRef
    );
    expect(unsafeConflicts.some((c) => c.category === "BOM_CONFLICT")).toBe(true);
  });

  it("Scenario 19 & 21: compares versions cleanly and validates JSON export/import roundtrip without duplicating rules", () => {
    const { v1, v2, v3Draft, testCases, catalogRef } = buildSeededRulesSnapshots();
    const diff = computeRulesStudioDiff(v1, v2, catalogRef);
    expect(diff.totalChanges).toBeGreaterThan(0);
    expect(diff.entries.some((e) => e.entityCode === "R-RNG-01")).toBe(true);
    expect(diff.entries.some((e) => e.entityCode === "CUTTING")).toBe(true);
    expect(diff.entries.some((e) => e.entityCode === "STALE_POLICY")).toBe(true);

    const bundle = buildRulesExportBundle({
      publishedSnapshot: v2,
      draftSnapshot: v3Draft,
      testCases,
      versions: [],
      auditEvents: [],
      includesDraft: true,
    });
    const preview = validateRulesImportJson(
      JSON.stringify(bundle),
      v2,
      v3Draft,
      catalogRef
    );
    expect(preview.valid).toBe(true);
    expect(preview.counts.rules).toBe(v3Draft.rules.length);
    expect(preview.counts.testCases).toBe(testCases.length);
    expect(preview.duplicateRuleCodes).toHaveLength(0);
  });
});
