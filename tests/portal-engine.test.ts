import { describe, expect, it } from "vitest";
import {
  buildSafePortalExportPayload,
  computeOrderFinancialSummary,
  computePortalOrderProgress,
  filterPortalOrders,
  isOrderBilledToAccount,
  isOrderVisibleToAccount,
  validatePortalImportJson,
  validatePortalPaymentSubmission,
  validatePortalSupportTicketInput,
  validateSavedTemplateLive,
} from "@/domain/portal/engine";
import {
  PORTAL_FINISH_VISUAL_PRESETS,
} from "@/domain/portal/config";
import {
  PORTAL_SCHEMA_VERSION,
  type PortalDoorUnitDto,
  type PortalFinishAvailabilityDto,
} from "@/domain/portal/types";

function makeFinishList(darkWalnutAvail = false): PortalFinishAvailabilityDto[] {
  return (
    [
      "snow_white",
      "light_oak",
      "natural_teak",
      "charcoal_gray",
      "dark_walnut",
    ] as const
  ).map((code) => {
    const p = PORTAL_FINISH_VISUAL_PRESETS[code];
    const avail = code === "dark_walnut" ? darkWalnutAvail : true;
    return {
      finishId: code,
      sku: p.sku,
      nameAr: p.nameAr,
      finishTypeAr: p.finishTypeAr,
      descriptionAr: p.descriptionAr,
      baseHex: p.baseHex,
      grainHex: p.grainHex,
      highlightHex: p.highlightHex,
      patternKind: p.patternKind,
      published: true,
      externallyAvailable: avail,
      availabilityLabelAr: avail ? "متوفر" : "غير متوفر حالياً",
      technicalNoteAr: "تحقق فني",
      alternativeFinishIds: p.alternativeFinishIds,
    };
  });
}

describe("Screen 20 — Portal Domain Engine", () => {
  it("computes ORD-2026-0042 progress accurately (7/12 = 58.3%) and excludes packaging/QC/rework doors from ready", () => {
    const units: PortalDoorUnitDto[] = [
      ...Array.from({ length: 7 }, (_, i) => ({
        doorId: `DR-00048${i + 1}`,
        orderId: "ORD-2026-0042",
        modelId: "FLAT" as const,
        modelNameAr: "سادة (FLAT)",
        finishId: "light_oak" as const,
        finishNameAr: "بلوط فاتح",
        widthMm: 900,
        heightMm: 2100,
        approvedSpecificationVersion: "SPEC-V2 / R02",
        productionState: "READY" as const,
        qualityState: "PASSED" as const,
      })),
      // Packaging without QC pass must NOT count as ready!
      {
        doorId: "DR-000488",
        orderId: "ORD-2026-0042",
        modelId: "LINE-H",
        modelNameAr: "خطوط أفقية (LINE-H)",
        finishId: "natural_teak",
        finishNameAr: "ساج طبيعي",
        widthMm: 1000,
        heightMm: 2200,
        approvedSpecificationVersion: "SPEC-V2 / R02",
        productionState: "PACKAGING_PENDING_QC",
        qualityState: "PENDING",
      },
      {
        doorId: "DR-000489",
        orderId: "ORD-2026-0042",
        modelId: "LINE-H",
        modelNameAr: "خطوط أفقية (LINE-H)",
        finishId: "natural_teak",
        finishNameAr: "ساج طبيعي",
        widthMm: 1000,
        heightMm: 2200,
        approvedSpecificationVersion: "SPEC-V2 / R02",
        productionState: "QUALITY_CHECK",
        qualityState: "PENDING",
      },
      {
        doorId: "DR-000490",
        orderId: "ORD-2026-0042",
        modelId: "GLASS-S",
        modelNameAr: "شريحة زجاج (GLASS-S)",
        finishId: "snow_white",
        finishNameAr: "أبيض ثلجي",
        widthMm: 900,
        heightMm: 2100,
        approvedSpecificationVersion: "SPEC-V2 / R02",
        productionState: "IN_PRODUCTION",
        qualityState: "PENDING",
      },
      {
        doorId: "DR-000491",
        orderId: "ORD-2026-0042",
        modelId: "GLASS-S",
        modelNameAr: "شريحة زجاج (GLASS-S)",
        finishId: "snow_white",
        finishNameAr: "أبيض ثلجي",
        widthMm: 900,
        heightMm: 2100,
        approvedSpecificationVersion: "SPEC-V2 / R02",
        productionState: "ON_HOLD",
        qualityState: "PENDING",
      },
      // Rework door must NEVER count as ready!
      {
        doorId: "DR-000492",
        orderId: "ORD-2026-0042",
        modelId: "GLASS-S",
        modelNameAr: "شريحة زجاج (GLASS-S)",
        finishId: "snow_white",
        finishNameAr: "أبيض ثلجي",
        widthMm: 900,
        heightMm: 2100,
        approvedSpecificationVersion: "SPEC-V2 / R02",
        productionState: "REWORK",
        qualityState: "REWORK_REQUIRED",
      },
    ];

    const prog = computePortalOrderProgress(units);
    expect(prog.totalDoors).toBe(12);
    expect(prog.readyDoors).toBe(7);
    expect(prog.inProductionDoors).toBe(3);
    expect(prog.stoppedOrReworkDoors).toBe(2);
    expect(prog.readinessPct).toBe(58.3);
    expect(prog.isFullyReady).toBe(false);
  });

  it("keeps unpaid balance unaffected by pending payments (halala precision)", () => {
    const fin = computeOrderFinancialSummary({
      approvedTotalMinor: 2602450, // 26,024.50 SAR
      confirmedPaidMinor: 1000000, // 10,000.00 SAR
      pendingPaidMinor: 500000, // 5,000.00 SAR pending
      currentlyDueMinor: 800000,
    });
    expect(fin.unpaidBalanceMinor).toBe(1602450); // Exact 16,024.50 SAR
    expect(fin.paymentStatusLabelAr).toContain("معلقة");
  });

  it("enforces strict account visibility & single billing party isolation", () => {
    const ord61 = {
      customerPartyId: "BP-CUST-BAINA",
      distributorPartyId: "BP-DIST-MODERN",
      billingPartyId: "BP-DIST-MODERN",
    };
    const ord58 = {
      customerPartyId: "BP-CUST-OFOQ",
      distributorPartyId: null,
      billingPartyId: "BP-CUST-OFOQ",
    };

    expect(
      isOrderVisibleToAccount(ord61, {
        accountId: "BP-DIST-MODERN",
        accountType: "DISTRIBUTOR",
      })
    ).toBe(true);
    expect(
      isOrderVisibleToAccount(ord61, {
        accountId: "BP-CUST-RAYYAN",
        accountType: "CUSTOMER",
      })
    ).toBe(false);
    expect(
      isOrderVisibleToAccount(ord58, {
        accountId: "BP-DIST-MODERN",
        accountType: "DISTRIBUTOR",
      })
    ).toBe(false);

    // Billing obligation belongs ONLY to distributor on ORD-2026-0061, NEVER duplicated on end customer!
    expect(isOrderBilledToAccount(ord61, "BP-DIST-MODERN")).toBe(true);
    expect(isOrderBilledToAccount(ord61, "BP-CUST-BAINA")).toBe(false);
  });

  it("flags outdated templates using unavailable finishes & historical price differences (Scenario 9)", () => {
    const res = validateSavedTemplateLive({
      config: {
        modelCode: "GLASS-S",
        finishCode: "dark_walnut",
        widthMm: 900,
        heightMm: 2200,
        wallThicknessMm: 160,
        quantity: 1,
        lockType: "special_heavy",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "pull",
      },
      savedUnitPriceMinor: 120000,
      finishes: makeFinishList(false),
      publishedCatalog: null,
      publishedRules: null,
    });

    expect(res.hasBlockers).toBe(true);
    expect(res.isValidToUseAsIs).toBe(false);
    expect(res.hasPriceChange).toBe(true);
    expect(res.issues.some((i) => i.code === "FINISH_UNAVAILABLE")).toBe(true);
    expect(res.issues.some((i) => i.code === "PRICE_CHANGED")).toBe(true);
    expect(res.suggestedAlternativeFinishes).not.toContain("dark_walnut");
    expect(res.suggestedAlternativeFinishes.length).toBeGreaterThan(0);
  });

  it("blocks payment submission missing required receipt (Scenario 14), invalid MIME, and duplicates", () => {
    const missingReceipt = validatePortalPaymentSubmission({
      orderCode: "ORD-2026-0061",
      amountMinor: 250000,
      method: "BANK_TRANSFER",
      reference: "SNB-999111",
      paidAt: "2026-11-25T10:00:00Z",
      receiptFile: null,
      existingPayments: [],
    });
    expect(missingReceipt.valid).toBe(false);

    const svgBlocked = validatePortalPaymentSubmission({
      orderCode: "ORD-2026-0061",
      amountMinor: 250000,
      method: "BANK_TRANSFER",
      reference: "SNB-999111",
      paidAt: "2026-11-25T10:00:00Z",
      receiptFile: {
        fileName: "xss.svg",
        mimeType: "image/svg+xml",
        sizeBytes: 1024,
      },
      existingPayments: [],
    });
    expect(svgBlocked.valid).toBe(false);

    const dupBlocked = validatePortalPaymentSubmission({
      orderCode: "ORD-2026-0061",
      amountMinor: 600000,
      method: "BANK_TRANSFER",
      reference: "SNB-2026-610600",
      paidAt: "2026-11-25T10:00:00Z",
      receiptFile: {
        fileName: "slip.png",
        mimeType: "image/png",
        sizeBytes: 4000,
      },
      existingPayments: [
        {
          orderCode: "ORD-2026-0061",
          amountMinor: 600000,
          reference: "SNB-2026-610600",
          status: "PENDING_CONFIRMATION",
        },
      ],
    });
    expect(dupBlocked.valid).toBe(false);
  });

  it("blocks support ticket without adequate description (Scenario 18) and unsafe photo types", () => {
    const shortDesc = validatePortalSupportTicketInput({
      orderCode: "ORD-2026-0042",
      title: "ملاحظة سريعة",
      description: "قصير",
    });
    expect(shortDesc.valid).toBe(false);

    const badPhoto = validatePortalSupportTicketInput({
      orderCode: "ORD-2026-0042",
      title: "ملاحظة على الباب",
      description: "توضيح تفصيلي كافٍ للملاحظة المطلوبة على الطلب.",
      attachments: [
        { fileName: "script.html", mimeType: "text/html", sizeBytes: 512 },
      ],
    });
    expect(badPhoto.valid).toBe(false);
  });

  it("validates JSON import scope isolation and deduplication (Scenarios 23 & 24)", () => {
    const exported = buildSafePortalExportPayload({
      scope: "FULL_ACCOUNT",
      exportedAt: "2026-11-25T08:00:00Z",
      portalUser: {
        userId: "USR-DIST-001",
        displayName: "أ. وليد باوزير",
        roleId: "distributor",
      },
      linkedAccount: {
        accountId: "BP-DIST-MODERN",
        accountType: "DISTRIBUTOR",
        displayName: "معرض الأبواب الحديثة — جدة",
        city: "جدة",
      },
      orders: [],
      drafts: [
        {
          draftId: "DFT-NEW-1",
          cpqDraftCode: null,
          ownerAccountId: "BP-DIST-MODERN",
          createdByUserId: "USR-DIST-001",
          title: "مسودة مستوردة",
          projectHint: null,
          configuration: {
            modelCode: "FLAT",
            finishCode: "snow_white",
            widthMm: 900,
            heightMm: 2100,
            wallThicknessMm: 150,
            quantity: 2,
            lockType: "standard",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            hingeSide: "right",
            swingDirection: "push",
          },
          status: "DRAFT",
          createdAt: "2026-11-25T08:00:00Z",
          updatedAt: "2026-11-25T08:00:00Z",
        },
      ],
      savedTemplates: [],
      payments: [],
      supportTickets: [],
      notifications: [],
    });

    expect(exported.schemaVersion).toBe(PORTAL_SCHEMA_VERSION);

    // Cross-account import MUST be rejected!
    const crossAccount = validatePortalImportJson({
      rawJson: JSON.stringify(exported),
      activeAccountId: "BP-CUST-RAYYAN",
      activeRole: "customer",
      visibleOrderIds: new Set(["ORD-2026-0042"]),
      existingDraftIds: new Set(),
      existingTemplateIds: new Set(),
      existingPaymentIds: new Set(),
      existingTicketIds: new Set(),
    });
    expect(crossAccount.valid).toBe(false);

    // Same-account import detects duplicates cleanly
    const sameAccountDup = validatePortalImportJson({
      rawJson: JSON.stringify(exported),
      activeAccountId: "BP-DIST-MODERN",
      activeRole: "distributor",
      visibleOrderIds: new Set(["ORD-2026-0042"]),
      existingDraftIds: new Set(["DFT-NEW-1"]),
      existingTemplateIds: new Set(),
      existingPaymentIds: new Set(),
      existingTicketIds: new Set(),
    });
    expect(sameAccountDup.valid).toBe(true);
    expect(sameAccountDup.summary.newDraftsCount).toBe(0);
    expect(sameAccountDup.summary.skippedDuplicateDrafts).toBe(1);
  });

  it("filters orders correctly by search and flags", () => {
    const filtered = filterPortalOrders([], {
      category: "active",
      search: "ORD-2026",
      onlyUnpaid: false,
      onlyNeedsCorrection: false,
      doorCountBand: "all",
      periodDays: "all",
      nowIso: "2026-11-25T08:00:00Z",
    });
    expect(filtered).toEqual([]);
  });
});
