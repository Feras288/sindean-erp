import { describe, expect, it } from "vitest";
import {
  PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR,
} from "@/domain/public-tracking/config";
import {
  aggregatePublicDoorGroups,
  buildPublicTimeline,
  buildPublicTrackingView,
  composeWhatsAppContact,
  computePublicDoorProgress,
  findForbiddenPublicTrackingKeys,
  isDoorOfficiallyReady,
  maskCustomerName,
  resolveOverallStageAndLifecycle,
} from "@/domain/public-tracking/engine";
import type { PublicTrackingUnitInput } from "@/domain/public-tracking/types";

describe("SINDEAN Screen 21 — Public Order Tracking Pure Engine", () => {
  it("masks customer names safely including canonical Rayyan example", () => {
    expect(maskCustomerName("مؤسسة الريان للمقاولات")).toBe(
      "مؤسسة الر... للمقاولات"
    );
    expect(maskCustomerName("شركة المدار للتطوير العمراني")).toBe(
      "شركة الم... العمراني"
    );
    expect(maskCustomerName("أحمد القحطاني")).toBe("أحمد الق...");
    expect(maskCustomerName("الريان")).toBe("الر...");
    expect(maskCustomerName("")).toBe("عميل سنديان");
  });

  it("enforces QC gate strictly: packaging without QC pass is NEVER counted ready (Scenario 7)", () => {
    const units: PublicTrackingUnitInput[] = [
      {
        unitKey: "D1",
        modelCode: "FLAT",
        finishCode: "light_oak",
        publicLocationKey: "READY",
        qcPassed: true,
        delivered: false,
      },
      {
        unitKey: "D2",
        modelCode: "LINE-H",
        finishCode: "natural_teak",
        publicLocationKey: "PACKAGING",
        qcPassed: false,
        delivered: false,
      },
      // Defensive test: even if location says READY without qcPassed, it MUST NOT count ready!
      {
        unitKey: "D3",
        modelCode: "GLASS-S",
        finishCode: "snow_white",
        publicLocationKey: "READY",
        qcPassed: false,
        delivered: false,
      },
    ];

    expect(isDoorOfficiallyReady(units[0]!)).toBe(true);
    expect(isDoorOfficiallyReady(units[1]!)).toBe(false);
    expect(isDoorOfficiallyReady(units[2]!)).toBe(false);

    const progress = computePublicDoorProgress(units);
    expect(progress.totalDoors).toBe(3);
    expect(progress.readyDoors).toBe(1);
    expect(progress.inProgressDoors).toBe(2);
    expect(progress.readinessPct).toBe(33.3);

    const groups = aggregatePublicDoorGroups(units, "SHOW_ALLOWED_STATIONS");
    expect(groups.find((g) => g.groupId === "READY")?.count).toBe(1);
    expect(groups.find((g) => g.groupId === "PACKAGING")?.count).toBe(1);
    expect(groups.find((g) => g.groupId === "AWAITING_QC")?.count).toBe(1);
    const totalGrouped = groups.reduce((acc, g) => acc + g.count, 0);
    expect(totalGrouped).toBe(units.length);
  });

  it("groups 7/3/2 split accurately with zero duplication and distinct models (Scenarios 5 & 6)", () => {
    const units: PublicTrackingUnitInput[] = [
      // 7 Ready: 3 FLAT, 2 LINE-H, 2 GLASS-S
      ...Array.from({ length: 3 }, (_, i) => ({
        unitKey: `R-F-${i}`,
        modelCode: "FLAT" as const,
        finishCode: "light_oak" as const,
        publicLocationKey: "READY" as const,
        qcPassed: true,
        delivered: false,
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        unitKey: `R-L-${i}`,
        modelCode: "LINE-H" as const,
        finishCode: "natural_teak" as const,
        publicLocationKey: "READY" as const,
        qcPassed: true,
        delivered: false,
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        unitKey: `R-G-${i}`,
        modelCode: "GLASS-S" as const,
        finishCode: "snow_white" as const,
        publicLocationKey: "READY" as const,
        qcPassed: true,
        delivered: false,
      })),
      // 3 Packaging
      ...Array.from({ length: 3 }, (_, i) => ({
        unitKey: `P-${i}`,
        modelCode: "LINE-H" as const,
        finishCode: "natural_teak" as const,
        publicLocationKey: "PACKAGING" as const,
        qcPassed: false,
        delivered: false,
      })),
      // 2 Cutting
      ...Array.from({ length: 2 }, (_, i) => ({
        unitKey: `C-${i}`,
        modelCode: "GLASS-S" as const,
        finishCode: "snow_white" as const,
        publicLocationKey: "CUTTING" as const,
        qcPassed: false,
        delivered: false,
      })),
    ];

    const progress = computePublicDoorProgress(units);
    expect(progress.totalDoors).toBe(12);
    expect(progress.readyDoors).toBe(7);
    expect(progress.readinessPct).toBe(58.3);
    expect(progress.headlineAr).toBe("7 من أصل 12 باباً جاهزة");

    const groups = aggregatePublicDoorGroups(units, "SHOW_ALLOWED_STATIONS");
    expect(groups.map((g) => [g.groupId, g.count])).toEqual([
      ["READY", 7],
      ["PACKAGING", 3],
      ["CUTTING", 2],
    ]);
    expect(groups.reduce((acc, g) => acc + g.count, 0)).toBe(12);

    const readyGroup = groups.find((g) => g.groupId === "READY")!;
    expect(
      readyGroup.modelSummaries.map((m) => [m.modelCode, m.count])
    ).toEqual([
      ["FLAT", 3],
      ["GLASS-S", 2],
      ["LINE-H", 2],
    ]);
  });

  it("never drops unknown unit locations (maps to STATUS_UPDATING to preserve sum === totalDoors)", () => {
    const units: PublicTrackingUnitInput[] = [
      {
        unitKey: "U1",
        modelCode: "FLAT",
        finishCode: "snow_white",
        publicLocationKey: "UNKNOWN",
        qcPassed: false,
        delivered: false,
      },
    ];
    const groups = aggregatePublicDoorGroups(units);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.groupId).toBe("STATUS_UPDATING");
    expect(groups[0]!.publicStageName).toBe("قيد تحديث الحالة");
    expect(groups[0]!.count).toBe(1);
  });

  it("resolves overall stage precedence accurately across partial ready, full ready, delivered, and non-standard states (Scenarios 2, 3, 8, 9)", () => {
    const baseTimestamps = {
      receivedAt: "2026-11-19T09:00:00Z",
      reviewedAt: "2026-11-20T09:00:00Z",
      approvedAt: "2026-11-21T09:00:00Z",
      productionStartedAt: "2026-11-22T09:00:00Z",
      readyAt: null,
      deliveredAt: null,
    };

    // Partial ready (7/12) MUST remain MANUFACTURING, even if declared READY!
    const partial = resolveOverallStageAndLifecycle({
      declaredLifecycleState: "READY",
      progress: {
        totalDoors: 12,
        readyDoors: 7,
        deliveredDoors: 0,
        inProgressDoors: 5,
        readinessPct: 58.3,
        headlineAr: "",
        subLabelAr: "",
      },
      timestamps: baseTimestamps,
    });
    expect(partial.overallStage).toBe("MANUFACTURING");
    expect(partial.effectiveLifecycleState).toBe("IN_PRODUCTION");

    // Full ready (12/12) without delivery event -> READY (NOT DELIVERED)
    const fullReady = resolveOverallStageAndLifecycle({
      declaredLifecycleState: "IN_PRODUCTION",
      progress: {
        totalDoors: 12,
        readyDoors: 12,
        deliveredDoors: 0,
        inProgressDoors: 0,
        readinessPct: 100,
        headlineAr: "",
        subLabelAr: "",
      },
      timestamps: { ...baseTimestamps, readyAt: "2026-11-24T12:00:00Z" },
    });
    expect(fullReady.overallStage).toBe("READY");
    expect(fullReady.effectiveLifecycleState).toBe("READY");

    const readyTimeline = buildPublicTimeline({
      overallStage: fullReady.overallStage,
      effectiveLifecycleState: fullReady.effectiveLifecycleState,
      timestamps: { ...baseTimestamps, readyAt: "2026-11-24T12:00:00Z" },
    });
    expect(readyTimeline.map((s) => s.stageName)).toEqual([
      "استلام",
      "مراجعة",
      "اعتماد",
      "تصنيع",
      "جاهز",
      "تسليم",
    ]);
    expect(readyTimeline[4]!.state).toBe("CURRENT");
    expect(readyTimeline[5]!.state).toBe("UPCOMING");

    // Documented delivery -> DELIVERED (all 6 stages COMPLETED)
    const delivered = resolveOverallStageAndLifecycle({
      declaredLifecycleState: "DELIVERED",
      progress: {
        totalDoors: 4,
        readyDoors: 0,
        deliveredDoors: 4,
        inProgressDoors: 0,
        readinessPct: 100,
        headlineAr: "",
        subLabelAr: "",
      },
      timestamps: {
        ...baseTimestamps,
        readyAt: "2026-11-24T12:00:00Z",
        deliveredAt: "2026-11-25T10:00:00Z",
      },
    });
    expect(delivered.overallStage).toBe("DELIVERED");
    const deliveredTimeline = buildPublicTimeline({
      overallStage: delivered.overallStage,
      effectiveLifecycleState: delivered.effectiveLifecycleState,
      timestamps: {
        ...baseTimestamps,
        readyAt: "2026-11-24T12:00:00Z",
        deliveredAt: "2026-11-25T10:00:00Z",
      },
    });
    expect(deliveredTimeline.every((s) => s.state === "COMPLETED")).toBe(true);

    // Rejected -> stops at REVIEW, APPROVED..DELIVERED NEVER completed
    const rejectedTimeline = buildPublicTimeline({
      overallStage: "REVIEW",
      effectiveLifecycleState: "REJECTED",
      timestamps: {
        receivedAt: "2026-11-20T09:00:00Z",
        reviewedAt: "2026-11-21T09:00:00Z",
        approvedAt: null,
        productionStartedAt: null,
        readyAt: null,
        deliveredAt: null,
      },
    });
    expect(rejectedTimeline[0]!.state).toBe("COMPLETED");
    expect(rejectedTimeline[1]!.state).toBe("STOPPED");
    expect(rejectedTimeline[2]!.state).toBe("UPCOMING");
    expect(rejectedTimeline[3]!.state).toBe("UPCOMING");
  });

  it("composes WhatsApp contact safely without tokens or invented phone numbers (Scenarios 17 & 18)", () => {
    const unconfigured = composeWhatsAppContact({
      orderDisplayId: "ORD-2026-0042",
      factoryWhatsAppNumber: null,
    });
    expect(unconfigured.available).toBe(false);
    expect(unconfigured.whatsappUrl).toBeNull();
    expect(unconfigured.unavailableNoticeAr).toBe(
      PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR
    );
    expect(unconfigured.inquiryMessageAr).toContain("ORD-2026-0042");
    expect(unconfigured.inquiryMessageAr).not.toContain("DEMO-VALID");

    const configured = composeWhatsAppContact({
      orderDisplayId: "ORD-2026-0042",
      factoryWhatsAppNumber: "+966 50 000 0000",
    });
    expect(configured.available).toBe(true);
    expect(configured.whatsappUrl).toMatch(/^https:\/\/wa\.me\/966500000000\?text=/);
    expect(configured.whatsappUrl).not.toContain("DEMO-VALID");
    expect(configured.unavailableNoticeAr).toBeNull();
  });

  it("produces zero forbidden financial/PII/internal/secret keys in PublicTrackingViewDto (Scenarios 15 & 16)", () => {
    const view = buildPublicTrackingView({
      orderCode: "ORD-2026-0042",
      rawCustomerName: "مؤسسة الريان للمقاولات",
      declaredLifecycleState: "IN_PRODUCTION",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      units: [
        {
          unitKey: "DR-000481",
          modelCode: "FLAT",
          finishCode: "light_oak",
          publicLocationKey: "READY",
          qcPassed: true,
          delivered: false,
        },
        {
          unitKey: "DR-000488",
          modelCode: "LINE-H",
          finishCode: "natural_teak",
          publicLocationKey: "AUTO_LINE",
          qcPassed: false,
          delivered: false,
        },
      ],
      timestamps: {
        receivedAt: "2026-11-19T09:15:00+03:00",
        reviewedAt: "2026-11-20T11:30:00+03:00",
        approvedAt: "2026-11-21T14:00:00+03:00",
        productionStartedAt: "2026-11-22T08:30:00+03:00",
        readyAt: null,
        deliveredAt: null,
      },
      expectedReadyAt: "2026-11-28T16:00:00+03:00",
      expectedReadyConfidence: "ESTIMATED",
      expectedDeliveryAt: null,
      expectedDeliveryConfidence: "UNAVAILABLE",
      lastPublicUpdateAt: "2026-11-25T06:45:00+03:00",
      specialNoticeAr: null,
      factoryWhatsAppNumber: null,
    });

    expect(findForbiddenPublicTrackingKeys(view)).toEqual([]);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("2602450");
    expect(serialized).not.toContain("26,024");
    expect(serialized).not.toContain("مؤسسة الريان للمقاولات");
    expect(view.maskedCustomerName).toBe("مؤسسة الر... للمقاولات");
  });
});
