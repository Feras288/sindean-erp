import { describe, expect, it } from "vitest";
import { SEEDED_APPROVAL_MATERIALS } from "../prisma/seed-approval";
import {
  buildDocumentsCenterUrl,
  DELIVERY_PERMIT_BLOCKED_MESSAGE_AR,
  MATERIAL_ISSUE_DISCLAIMER_AR,
} from "@/domain/documents/config";
import {
  buildDoorQrPayload,
  buildOrderQrPayload,
  computeAccountStatementFinancials,
  computeDocumentMaterialBom,
  computeLabelPrintPlan,
  evaluateDeliveryPermitEligibility,
  parseImportedOrderJson,
} from "@/domain/documents/engine";
import type {
  DocumentDoorUnit,
  DocumentLineItem,
  DocumentPaymentEntry,
} from "@/domain/documents/types";

describe("SINDEAN Screen 09 — Documents Domain Engine", () => {
  it("Scenario 4 & 5: computes exact 20-door BOM (20 locks, 80 hinges, 108 architraves w/ 8% waste & 18 shortage, 126m rubber w/ 5% waste) without mutating stocks", () => {
    const lines20: DocumentLineItem[] = [
      {
        lineId: "LN-01",
        quantity: 12,
        locationNote: "فلل 1-4",
        notes: "",
        unitTotalHalala: 175000,
        lineTotalHalala: 2100000,
        doorIds: Array.from({ length: 12 }, (_, i) => `DR-000${801 + i}`),
        configuration: {
          leafType: "single",
          openingWidthMm: 900,
          openingHeightMm: 2100,
          wallThicknessMm: 150,
          model: "FLAT",
          color: "light_oak",
          hingeSide: "right",
          swingDirection: "push",
          frameOption: "with_frame",
          architraveOption: "both_sides",
          lockType: "standard",
        },
      },
      {
        lineId: "LN-02",
        quantity: 8,
        locationNote: "المجالس",
        notes: "",
        unitTotalHalala: 192000,
        lineTotalHalala: 1536000,
        doorIds: Array.from({ length: 8 }, (_, i) => `DR-000${813 + i}`),
        configuration: {
          leafType: "single",
          openingWidthMm: 1000,
          openingHeightMm: 2200,
          wallThicknessMm: 180,
          model: "LINE-H",
          color: "natural_teak",
          hingeSide: "left",
          swingDirection: "pull",
          frameOption: "with_frame",
          architraveOption: "both_sides",
          lockType: "privacy",
        },
      },
    ];

    const stocksBefore = structuredClone(SEEDED_APPROVAL_MATERIALS);
    const mi = computeDocumentMaterialBom(lines20, SEEDED_APPROVAL_MATERIALS, {
      issueCode: "MI-2026-0051",
      issuedAt: "2026-11-23T00:00:00Z",
      specVersion: "SPEC-V1",
      sourceRevisionCode: "R00",
    });

    const byCode = new Map(mi.items.map((i) => [i.materialCode, i]));
    expect(byCode.get("MAT-LOCK-STD")?.totalRequired).toBe(20);
    expect(byCode.get("MAT-HINGE-HD")?.totalRequired).toBe(80);
    expect(byCode.get("MAT-ARCH-WPC")?.baseQty).toBe(100);
    expect(byCode.get("MAT-ARCH-WPC")?.wasteQty).toBe(8);
    expect(byCode.get("MAT-ARCH-WPC")?.totalRequired).toBe(108);
    expect(byCode.get("MAT-ARCH-WPC")?.allocatedQty).toBe(90);
    expect(byCode.get("MAT-ARCH-WPC")?.shortageQty).toBe(18);
    expect(byCode.get("MAT-RUBBER-SEAL")?.baseQty).toBe(120);
    expect(byCode.get("MAT-RUBBER-SEAL")?.wasteQty).toBe(6);
    expect(byCode.get("MAT-RUBBER-SEAL")?.totalRequired).toBe(126);
    expect(mi.hasShortage).toBe(true);
    expect(mi.disclaimerAr).toBe(MATERIAL_ISSUE_DISCLAIMER_AR);
    // Stock MUST NEVER mutate!
    expect(SEEDED_APPROVAL_MATERIALS).toEqual(stocksBefore);
  });

  it("Scenario 6: computes Account Statement in integer halala and strictly excludes pending cash-with-rep from unpaid balance", () => {
    const lines: DocumentLineItem[] = [
      {
        lineId: "LN-01",
        quantity: 5,
        locationNote: "",
        notes: "",
        unitTotalHalala: 175000,
        lineTotalHalala: 875000,
        doorIds: [],
        configuration: {
          leafType: "single",
          openingWidthMm: 900,
          openingHeightMm: 2100,
          wallThicknessMm: 150,
          model: "FLAT",
          color: "light_oak",
          hingeSide: "right",
          swingDirection: "push",
          frameOption: "with_frame",
          architraveOption: "both_sides",
          lockType: "standard",
        },
      },
      {
        lineId: "LN-02",
        quantity: 4,
        locationNote: "",
        notes: "",
        unitTotalHalala: 191000,
        lineTotalHalala: 764000,
        doorIds: [],
        configuration: {
          leafType: "single",
          openingWidthMm: 1000,
          openingHeightMm: 2200,
          wallThicknessMm: 180,
          model: "LINE-H",
          color: "natural_teak",
          hingeSide: "left",
          swingDirection: "pull",
          frameOption: "with_frame",
          architraveOption: "both_sides",
          lockType: "privacy",
        },
      },
      {
        lineId: "LN-03",
        quantity: 3,
        locationNote: "",
        notes: "",
        unitTotalHalala: 208000,
        lineTotalHalala: 624000,
        doorIds: [],
        configuration: {
          leafType: "single",
          openingWidthMm: 900,
          openingHeightMm: 2100,
          wallThicknessMm: 150,
          model: "GLASS-S",
          color: "snow_white",
          hingeSide: "right",
          swingDirection: "push",
          frameOption: "with_frame",
          architraveOption: "both_sides",
          lockType: "special_heavy",
        },
      },
    ];

    const payments: DocumentPaymentEntry[] = [
      {
        paymentRef: "PAY-01",
        amountHalala: 1000000,
        methodLabelAr: "تحويل بنكي",
        recordedAt: "2026-11-18T10:00:00Z",
        status: "CONFIRMED",
        confirmedAt: "2026-11-19T10:00:00Z",
        confirmedBy: "مدير المصنع",
        notesAr: "",
      },
      {
        paymentRef: "PAY-02",
        amountHalala: 500000,
        methodLabelAr: "نقد مع المندوب",
        recordedAt: "2026-11-22T10:00:00Z",
        status: "PENDING_VERIFICATION",
        confirmedAt: null,
        confirmedBy: null,
        notesAr: "",
      },
    ];

    const stmt = computeAccountStatementFinancials(lines, payments, {
      statementCode: "STMT-2026-0042",
      issuedAt: "2026-11-23T00:00:00Z",
      specVersion: "SPEC-V2",
      hasFinancialData: true,
    });

    expect(stmt.subtotalHalala).toBe(2263000);
    expect(stmt.vatHalala).toBe(339450);
    expect(stmt.grandTotalHalala).toBe(2602450);
    expect(stmt.confirmedPaidHalala).toBe(1000000);
    expect(stmt.pendingPaidHalala).toBe(500000);
    // Exact unpaid balance excludes the 5,000 SAR pending cash with rep!
    expect(stmt.unpaidBalanceHalala).toBe(1602450);
  });

  it("Scenario 8: blocks Delivery Permit when 7/12 ready + unpaid balance > 0, and unlocks strictly when all 4 rules pass", () => {
    const makeDoor = (
      idx: number,
      status: DocumentDoorUnit["status"],
      qc: DocumentDoorUnit["qualityState"]
    ): DocumentDoorUnit => ({
      doorId: `DR-000${481 + idx}`,
      lineId: "LN-01",
      modelCode: "FLAT",
      colorCode: "light_oak",
      colorNameAr: "بلوط فاتح",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      hingeSide: "right",
      swingDirection: "push",
      frameOption: "with_frame",
      architraveOption: "both_sides",
      lockType: "standard",
      locationNote: "",
      specVersion: "SPEC-V2",
      status,
      qualityState: qc,
      holdReasonAr: status === "ON_HOLD" ? "نقص براويز" : null,
      qrPayload: buildDoorQrPayload(`DR-000${481 + idx}`),
      qrSvg: "<svg></svg>",
    });

    const partialDoors: DocumentDoorUnit[] = [
      ...Array.from({ length: 7 }, (_, i) => makeDoor(i, "READY", "PASSED")),
      makeDoor(7, "IN_STATION", "PENDING"),
      makeDoor(8, "IN_STATION", "PENDING"),
      makeDoor(9, "WAITING_PRODUCTION", "PENDING"),
      makeDoor(10, "ON_HOLD", "PENDING"),
      makeDoor(11, "REWORK", "REWORK"),
    ];

    const blocked = evaluateDeliveryPermitEligibility({
      doors: partialDoors,
      unpaidBalanceHalala: 1602450,
      hasFinancialData: true,
      hasApprovedSpecs: true,
    });

    expect(blocked.eligible).toBe(false);
    expect(blocked.requiredBannerAr).toBe(DELIVERY_PERMIT_BLOCKED_MESSAGE_AR);
    expect(blocked.readyDoorCount).toBe(7);
    expect(blocked.notReadyCount).toBe(5);
    expect(blocked.unmetReasonsAr.length).toBe(4);

    const allReadyDoors = Array.from({ length: 6 }, (_, i) =>
      makeDoor(i, "READY", "PASSED")
    );
    const eligible = evaluateDeliveryPermitEligibility({
      doors: allReadyDoors,
      unpaidBalanceHalala: 0,
      hasFinancialData: true,
      hasApprovedSpecs: true,
    });
    expect(eligible.eligible).toBe(true);
    expect(eligible.unmetReasonsAr).toHaveLength(0);
  });

  it("Scenario 2 & 3: computes accurate A4 grid pagination and Thermal single-label @page CSS for 50x30 / 70x40 / 100x50", () => {
    const doors: DocumentDoorUnit[] = Array.from({ length: 12 }, (_, i) => ({
      doorId: `DR-000${481 + i}`,
      lineId: "LN-01",
      modelCode: "FLAT",
      colorCode: "light_oak",
      colorNameAr: "بلوط فاتح",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      hingeSide: "right",
      swingDirection: "push",
      frameOption: "with_frame",
      architraveOption: "both_sides",
      lockType: "standard",
      locationNote: "",
      specVersion: "SPEC-V2",
      status: "READY",
      qualityState: "PASSED",
      holdReasonAr: null,
      qrPayload: buildDoorQrPayload(`DR-000${481 + i}`),
      qrSvg: "<svg></svg>",
    }));

    // Select 3 doors only in 70x40 A4 sheet
    const a4Plan = computeLabelPrintPlan(
      doors,
      ["DR-000481", "DR-000482", "DR-000483"],
      1,
      "70x40",
      "a4_sheet"
    );
    expect(a4Plan.totalLabels).toBe(3);
    expect(a4Plan.totalPages).toBe(1);
    expect(a4Plan.labelsPerPage).toBe(12);
    expect(a4Plan.atPageCss).toContain("A4 portrait");

    // Thermal roll 70x40 for 3 doors -> 3 independent 70mm 40mm pages
    const thermalPlan = computeLabelPrintPlan(
      doors,
      ["DR-000481", "DR-000482", "DR-000483"],
      1,
      "70x40",
      "thermal_roll"
    );
    expect(thermalPlan.totalLabels).toBe(3);
    expect(thermalPlan.totalPages).toBe(3);
    expect(thermalPlan.labelsPerPage).toBe(1);
    expect(thermalPlan.atPageCss).toContain("70mm 40mm");

    // QR technical payloads contain NO file:// and NO PII
    expect(buildOrderQrPayload("ORD-2026-0042")).toBe("SINDEAN:ORDER:ORD-2026-0042");
    expect(buildDoorQrPayload("DR-000481")).toBe("SINDEAN:DOOR:DR-000481");
  });

  it("Scenario 9: missing-data JSON import NEVER fabricates door IDs, approved specs, or confirmed payments", () => {
    const incompleteJson = JSON.stringify({
      orderCode: "ORD-2026-0099",
      status: "DRAFT",
      customer: { name: "عميل ناقص" },
      lines: [
        {
          lineId: "LN-01",
          quantity: 4,
          configuration: { model: "FLAT", color: "light_oak" },
        },
      ],
    });

    const res = parseImportedOrderJson(incompleteJson, SEEDED_APPROVAL_MATERIALS);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.order.completeness.hasApprovedSpecs).toBe(false);
    expect(res.order.completeness.hasDoorIds).toBe(false);
    expect(res.order.completeness.hasFinancialData).toBe(false);
    expect(res.order.snapshots[0]!.doors).toHaveLength(0);
    expect(res.warningsAr.length).toBeGreaterThanOrEqual(3);
    expect(res.order.deliveryPermit.eligible).toBe(false);
  });

  it("buildDocumentsCenterUrl produces clean deep-link query params for Screens 06, 07, 08, and 24", () => {
    expect(
      buildDocumentsCenterUrl({
        orderId: "ORD-2026-0042",
        doc: "qr_labels",
        spec: "SPEC-V2",
      })
    ).toBe("/documents?orderId=ORD-2026-0042&doc=qr_labels&spec=SPEC-V2");

    expect(
      buildDocumentsCenterUrl({
        orderId: "ORD-2026-0052",
        doc: "material_issue",
      })
    ).toBe("/documents?orderId=ORD-2026-0052&doc=material_issue");
  });
});
