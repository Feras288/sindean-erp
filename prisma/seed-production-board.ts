import { Prisma, type PrismaClient } from "@prisma/client";
import {
  COLOR_SWATCH_META,
  DEFAULT_PRODUCTION_BOARD_CONFIG,
  DEFAULT_STATION_CONFIGS,
  PRODUCTION_STATIONS_ORDER,
} from "../src/domain/production-board/config";
import type {
  DoorColorCode,
  DoorModelCode,
  ProductionBoardDoorDto,
  ProductionEventRecord,
  ProductionLocationKind,
  ProductionOperationRecord,
  ProductionQualityRecord,
  ProductionReworkRecord,
  ProductionStationCode,
  ProductionStopRecord,
} from "../src/domain/production-board/types";

function minAgo(nowMs: number, minutes: number): string {
  return new Date(nowMs - minutes * 60_000).toISOString();
}

function hoursAgo(nowMs: number, hours: number): string {
  return new Date(nowMs - hours * 3_600_000).toISOString();
}

function hoursAhead(nowMs: number, hours: number): string {
  return new Date(nowMs + hours * 3_600_000).toISOString();
}

function makeCompletedStationEvents(params: {
  doorCode: string;
  stations: Array<{
    code: ProductionStationCode;
    actualMin: number;
    endedMinsAgo: number;
    actor: string;
  }>;
  nowMs: number;
}): ProductionEventRecord[] {
  const events: ProductionEventRecord[] = [];
  for (const st of params.stations) {
    const cfg = DEFAULT_STATION_CONFIGS[st.code];
    const endIso = minAgo(params.nowMs, st.endedMinsAgo);
    const startIso = minAgo(params.nowMs, st.endedMinsAgo + st.actualMin);
    const variance = st.actualMin - cfg.referenceMinutes;
    events.push({
      eventId: `EVT-${params.doorCode}-${st.code}-START`,
      doorCode: params.doorCode,
      type: "OPERATION_STARTED",
      typeLabelAr: "بدء العمل بالمحطة",
      stationCode: st.code,
      stationLabelAr: cfg.nameAr,
      actorName: st.actor,
      timestamp: startIso,
      startedAt: startIso,
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: cfg.referenceMinutes,
      varianceMinutes: null,
      resultAr: "تم البدء",
      notesAr: `بدء تشغيل ${cfg.nameAr} وفق اللقطة المعتمدة.`,
    });
    events.push({
      eventId: `EVT-${params.doorCode}-${st.code}-DONE`,
      doorCode: params.doorCode,
      type: "OPERATION_COMPLETED",
      typeLabelAr: "إكمال عملية المحطة",
      stationCode: st.code,
      stationLabelAr: cfg.nameAr,
      actorName: st.actor,
      timestamp: endIso,
      startedAt: startIso,
      endedAt: endIso,
      actualMinutes: st.actualMin,
      referenceMinutes: cfg.referenceMinutes,
      varianceMinutes: variance,
      resultAr: "مكتملة",
      notesAr:
        variance > 0
          ? `اكتملت بزيادة +${variance} دقيقة عن المرجعي.`
          : variance < 0
            ? `اكتملت أسرع بـ ${Math.abs(variance)} دقيقة عن المرجعي.`
            : "مطابقة للمدة المرجعية.",
    });
  }
  return events;
}

function makeRunningOp(params: {
  doorCode: string;
  stationCode: ProductionStationCode;
  elapsedActiveMin: number;
  expectedMin: number;
  enteredMinAgo: number;
  nowMs: number;
  operators: string[];
}): ProductionOperationRecord {
  return {
    operationId: `OP-${params.doorCode}-${params.stationCode}`,
    doorCode: params.doorCode,
    stationCode: params.stationCode,
    state: "RUNNING",
    enteredAt: minAgo(params.nowMs, params.enteredMinAgo),
    startedAt: minAgo(params.nowMs, params.elapsedActiveMin),
    completedAt: null,
    expectedDurationMs: params.expectedMin * 60_000,
    accumulatedActiveMs: 0,
    activeStartedAt: minAgo(params.nowMs, params.elapsedActiveMin),
    operatorNames: params.operators,
  };
}

export function buildSeededProductionBoardDoors(
  now: Date = new Date()
): Omit<ProductionBoardDoorDto, "id">[] {
  const nowMs = now.getTime();
  const doors: Omit<ProductionBoardDoorDto, "id">[] = [];

  const pushDoor = (
    spec: Omit<ProductionBoardDoorDto, "id" | "colorNameAr"> & {
      colorNameAr?: string;
    }
  ) => {
    doors.push({
      ...spec,
      colorNameAr: spec.colorNameAr ?? COLOR_SWATCH_META[spec.colorCode].nameAr,
    });
  };

  // =========================================================================
  // 1. CANONICAL REFERENCE ORDER ORD-2026-0042 (12 DOORS: DR-000481..000492)
  //    7 READY (passed QC, undelivered) + 5 ACTIVE (consistent with Screen 06!)
  // =========================================================================
  const ord42Due = hoursAhead(nowMs, 96);
  const ord42Base = {
    orderCode: "ORD-2026-0042",
    customerName: "مؤسسة الريان للمقاولات",
    distributorName: "معرض الأبواب الحديثة — جدة",
    salesRepName: "خالد العتيبي",
    plannedDeliveryAt: ord42Due,
    specVersion: "SPEC-ORD42-V2",
    source: "SEEDED" as const,
  };

  // 7 Ready Doors: DR-000481..DR-000485 (FLAT, light_oak) + DR-000486..DR-000487 (LINE-H, natural_teak)
  const readySpecs: Array<{
    code: string;
    lineId: string;
    model: DoorModelCode;
    color: DoorColorCode;
    w: number;
    h: number;
    wall: number;
    doneHoursAgo: number;
  }> = [
    { code: "DR-000481", lineId: "LN-01", model: "FLAT", color: "light_oak", w: 900, h: 2100, wall: 150, doneHoursAgo: 18 },
    { code: "DR-000482", lineId: "LN-01", model: "FLAT", color: "light_oak", w: 900, h: 2100, wall: 150, doneHoursAgo: 16 },
    { code: "DR-000483", lineId: "LN-01", model: "FLAT", color: "light_oak", w: 900, h: 2100, wall: 150, doneHoursAgo: 14 },
    { code: "DR-000484", lineId: "LN-01", model: "FLAT", color: "light_oak", w: 900, h: 2100, wall: 150, doneHoursAgo: 12 },
    { code: "DR-000485", lineId: "LN-01", model: "FLAT", color: "light_oak", w: 900, h: 2100, wall: 150, doneHoursAgo: 10 },
    { code: "DR-000486", lineId: "LN-02", model: "LINE-H", color: "natural_teak", w: 1000, h: 2200, wall: 180, doneHoursAgo: 8 },
    { code: "DR-000487", lineId: "LN-02", model: "LINE-H", color: "natural_teak", w: 1000, h: 2200, wall: 180, doneHoursAgo: 6 },
  ];

  for (const rs of readySpecs) {
    const baseMin = rs.doneHoursAgo * 60;
    const completedEvts = makeCompletedStationEvents({
      doorCode: rs.code,
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 14, endedMinsAgo: baseMin + 120, actor: "م. فهد العنزي" },
        { code: "CUTTING", actualMin: 13, endedMinsAgo: baseMin + 95, actor: "أ. سالم الدوسري" },
        { code: "AUTO_LINE", actualMin: 20, endedMinsAgo: baseMin + 65, actor: "فني ماجد القحطاني" },
        { code: "FRAMES", actualMin: 15, endedMinsAgo: baseMin + 35, actor: "فني سلطان الحربي" },
        { code: "PACKAGING", actualMin: 10, endedMinsAgo: baseMin + 15, actor: "فني طارق الشمري" },
      ],
    });
    const qcIso = minAgo(nowMs, baseMin);
    const qcRecord: ProductionQualityRecord = {
      qualityId: `QC-${rs.code}-01`,
      doorCode: rs.code,
      inspectedAt: qcIso,
      inspectorName: "م. ناصر العتيبي (فحص الجودة)",
      result: "PASSED",
      findingsAr: "مطابقة تامة للأبعاد والتشطيب والمفصلات واجتياز بوابة الجودة النهائية.",
      linkedReworkId: null,
    };
    completedEvts.push(
      {
        eventId: `EVT-${rs.code}-QC-PASS`,
        doorCode: rs.code,
        type: "QUALITY_PASSED",
        typeLabelAr: "قبول فحص الجودة النهائي",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "فحص الجودة النهائي",
        actorName: qcRecord.inspectorName,
        timestamp: qcIso,
        startedAt: minAgo(nowMs, baseMin + 6),
        endedAt: qcIso,
        actualMinutes: 6,
        referenceMinutes: 8,
        varianceMinutes: -2,
        resultAr: "مقبول",
        notesAr: qcRecord.findingsAr,
      },
      {
        eventId: `EVT-${rs.code}-READY`,
        doorCode: rs.code,
        type: "READY_RECORDED",
        typeLabelAr: "تسجيل الجاهزية للتسليم",
        stationCode: null,
        stationLabelAr: "مخزون الجاهز",
        actorName: qcRecord.inspectorName,
        timestamp: qcIso,
        startedAt: null,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "جاهز (غير مسلّم)",
        notesAr: "أُدرج الباب ضمن منطقة الجاهز بانتظار إذن التسليم.",
      }
    );

    pushDoor({
      ...ord42Base,
      doorCode: rs.code,
      lineId: rs.lineId,
      modelCode: rs.model,
      colorCode: rs.color,
      widthMm: rs.w,
      heightMm: rs.h,
      wallThicknessMm: rs.wall,
      locationKind: "ready",
      locationStation: null,
      enteredLocationAt: qcIso,
      lastProgressAt: qcIso,
      isStopped: false,
      isRework: false,
      qualityStatus: "PASSED",
      delivered: false,
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      events: completedEvts,
      qualityRecords: [qcRecord],
    });
  }

  // DR-000488: AUTO_LINE running OVERRUN (24 min active vs 18 min ref -> +6 min overrun! Scenarios 3 & 11)
  const ev488 = makeCompletedStationEvents({
    doorCode: "DR-000488",
    nowMs,
    stations: [
      { code: "CLADDING", actualMin: 14, endedMinsAgo: 95, actor: "م. فهد العنزي" },
      { code: "CUTTING", actualMin: 14, endedMinsAgo: 55, actor: "أ. سالم الدوسري" },
    ],
  });
  ev488.push({
    eventId: "EVT-DR-000488-AUTO_LINE-START",
    doorCode: "DR-000488",
    type: "OPERATION_STARTED",
    typeLabelAr: "بدء العمل بالمحطة",
    stationCode: "AUTO_LINE",
    stationLabelAr: "الخط الآلي",
    actorName: "فني ماجد القحطاني",
    timestamp: minAgo(nowMs, 24),
    startedAt: minAgo(nowMs, 24),
    endedAt: null,
    actualMinutes: null,
    referenceMinutes: 18,
    varianceMinutes: null,
    resultAr: "قيد التنفيذ",
    notesAr: "تشكيل خطوط أفقية LINE-H وتفريغ مجرى القفل بدقة CNC (تجاوزت المدة المرجعية بـ +6 د).",
  });
  pushDoor({
    ...ord42Base,
    doorCode: "DR-000488",
    lineId: "LN-02",
    modelCode: "LINE-H",
    colorCode: "natural_teak",
    widthMm: 1000,
    heightMm: 2200,
    wallThicknessMm: 180,
    locationKind: "station",
    locationStation: "AUTO_LINE",
    enteredLocationAt: minAgo(nowMs, 29),
    lastProgressAt: minAgo(nowMs, 24),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000488",
      stationCode: "AUTO_LINE",
      elapsedActiveMin: 24,
      expectedMin: 18,
      enteredMinAgo: 29,
      nowMs,
      operators: ["فني ماجد القحطاني", "فني نواف السبيعي"],
    }),
    activeStop: null,
    activeRework: null,
    events: ev488,
    qualityRecords: [],
  });

  // DR-000489: FRAMES running at ~85% (13 min / 15 min -> amber warning! Scenario 4)
  const ev489 = makeCompletedStationEvents({
    doorCode: "DR-000489",
    nowMs,
    stations: [
      { code: "CLADDING", actualMin: 15, endedMinsAgo: 120, actor: "م. فهد العنزي" },
      { code: "CUTTING", actualMin: 12, endedMinsAgo: 85, actor: "أ. سالم الدوسري" },
      { code: "AUTO_LINE", actualMin: 22, endedMinsAgo: 40, actor: "فني ماجد القحطاني" },
    ],
  });
  ev489.push({
    eventId: "EVT-DR-000489-FRAMES-START",
    doorCode: "DR-000489",
    type: "OPERATION_STARTED",
    typeLabelAr: "بدء العمل بالمحطة",
    stationCode: "FRAMES",
    stationLabelAr: "الحلوق والبراويز",
    actorName: "فني سلطان الحربي",
    timestamp: minAgo(nowMs, 13),
    startedAt: minAgo(nowMs, 13),
    endedAt: null,
    actualMinutes: null,
    referenceMinutes: 15,
    varianceMinutes: null,
    resultAr: "قيد التنفيذ",
    notesAr: "تجهيز حلق WPC بسماكة جدار 180 مم وربر العزل الصوتي.",
  });
  pushDoor({
    ...ord42Base,
    doorCode: "DR-000489",
    lineId: "LN-02",
    modelCode: "LINE-H",
    colorCode: "natural_teak",
    widthMm: 1000,
    heightMm: 2200,
    wallThicknessMm: 180,
    locationKind: "station",
    locationStation: "FRAMES",
    enteredLocationAt: minAgo(nowMs, 16),
    lastProgressAt: minAgo(nowMs, 13),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000489",
      stationCode: "FRAMES",
      elapsedActiveMin: 13,
      expectedMin: 15,
      enteredMinAgo: 16,
      nowMs,
      operators: ["فني سلطان الحربي"],
    }),
    activeStop: null,
    activeRework: null,
    events: ev489,
    qualityRecords: [],
  });

  // DR-000490: Inter-station Queue waiting for AUTO_LINE!
  const ev490 = makeCompletedStationEvents({
    doorCode: "DR-000490",
    nowMs,
    stations: [
      { code: "CLADDING", actualMin: 14, endedMinsAgo: 190, actor: "م. فهد العنزي" },
      { code: "CUTTING", actualMin: 13, endedMinsAgo: 135, actor: "أ. سالم الدوسري" },
    ],
  });
  ev490.push({
    eventId: "EVT-DR-000490-Q-AUTO",
    doorCode: "DR-000490",
    type: "QUEUED_FOR_NEXT",
    typeLabelAr: "انتقال إلى طابور الانتظار",
    stationCode: "AUTO_LINE",
    stationLabelAr: "بانتظار الخط الآلي",
    actorName: "أ. سالم الدوسري",
    timestamp: minAgo(nowMs, 134),
    startedAt: null,
    endedAt: null,
    actualMinutes: null,
    referenceMinutes: null,
    varianceMinutes: null,
    resultAr: "في طابور الانتظار",
    notesAr: "أتم القص وبانتظار تفريغ فتحة الزجاج المصنفر GLASS-S على الخط الآلي.",
  });
  pushDoor({
    ...ord42Base,
    doorCode: "DR-000490",
    lineId: "LN-03",
    modelCode: "GLASS-S",
    colorCode: "snow_white",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    locationKind: "interstation_queue",
    locationStation: "AUTO_LINE",
    enteredLocationAt: minAgo(nowMs, 134),
    lastProgressAt: minAgo(nowMs, 134),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: null,
    activeStop: null,
    activeRework: null,
    events: ev490,
    qualityRecords: [],
  });

  // DR-000491: STOPPED inside CUTTING (active processing frozen at 7 min; stop timer ticking 4h 20m! Scenario 5)
  const stop491Start = minAgo(nowMs, 260);
  const stop491: ProductionStopRecord = {
    stopId: "STP-DR-000491-01",
    doorCode: "DR-000491",
    stationCode: "CUTTING",
    reasonCode: "MATERIAL_SHORTAGE",
    reasonAr: "نقص مادة — بانتظار توريد شريحة زجاج أمان مصنفر 6 مم وقفل خدمة شاقة",
    startedAt: stop491Start,
    endedAt: null,
    recordedBy: "أ. سالم الدوسري",
    resolvedBy: null,
    resolutionNoteAr: null,
    requiresManagerApproval: true,
    escalatedAt: null,
  };
  const ev491 = makeCompletedStationEvents({
    doorCode: "DR-000491",
    nowMs,
    stations: [
      { code: "CLADDING", actualMin: 15, endedMinsAgo: 340, actor: "م. فهد العنزي" },
    ],
  });
  ev491.push(
    {
      eventId: "EVT-DR-000491-CUT-START",
      doorCode: "DR-000491",
      type: "OPERATION_STARTED",
      typeLabelAr: "بدء العمل بالمحطة",
      stationCode: "CUTTING",
      stationLabelAr: "القص",
      actorName: "أ. سالم الدوسري",
      timestamp: minAgo(nowMs, 267),
      startedAt: minAgo(nowMs, 267),
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: 12,
      varianceMinutes: null,
      resultAr: "بدأت ثم توقفت",
      notesAr: "تم تنفيذ القص المبدئي لمدة 7 دقائق قبل رصد العجز.",
    },
    {
      eventId: "EVT-DR-000491-STOP",
      doorCode: "DR-000491",
      type: "OPERATION_STOPPED",
      typeLabelAr: "تسجيل توقف تشغيلي",
      stationCode: "CUTTING",
      stationLabelAr: "القص",
      actorName: "أ. سالم الدوسري",
      timestamp: stop491Start,
      startedAt: stop491Start,
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: null,
      varianceMinutes: null,
      resultAr: "متوقف",
      notesAr: stop491.reasonAr,
    }
  );
  pushDoor({
    ...ord42Base,
    doorCode: "DR-000491",
    lineId: "LN-03",
    modelCode: "GLASS-S",
    colorCode: "snow_white",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    locationKind: "station",
    locationStation: "CUTTING",
    enteredLocationAt: minAgo(nowMs, 275),
    lastProgressAt: minAgo(nowMs, 267),
    isStopped: true,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: {
      operationId: "OP-DR-000491-CUTTING",
      doorCode: "DR-000491",
      stationCode: "CUTTING",
      state: "STOPPED",
      enteredAt: minAgo(nowMs, 275),
      startedAt: minAgo(nowMs, 267),
      completedAt: null,
      expectedDurationMs: 16 * 60_000,
      accumulatedActiveMs: 7 * 60_000, // STRICTLY FROZEN AT 7 MIN!
      activeStartedAt: null,
      operatorNames: ["أ. سالم الدوسري"],
    },
    activeStop: stop491,
    activeRework: null,
    events: ev491,
    qualityRecords: [],
  });

  // DR-000492: REWORK in CLADDING (returned after failed QC; ALL prior completed ops preserved! Scenario 6)
  const qcFail492Iso = minAgo(nowMs, 42);
  const rework492: ProductionReworkRecord = {
    reworkId: "RWK-DR-000492-01",
    doorCode: "DR-000492",
    sourceEventId: "EVT-DR-000492-QC-FAIL",
    sourceStationOrGateAr: "فحص الجودة النهائي",
    reasonAr: "خدش سطحي في طبقة التلبيس الأبيض الثلجي عند الحافة العلوية — يلزم إعادة التلبيس.",
    targetStationCode: "CLADDING",
    decisionAr: "إعادة الباب إلى محطة التلبيس دون محو السجل السابق ثم إعادة فحص الجودة.",
    startedAt: minAgo(nowMs, 11),
    completedAt: null,
    resultAr: null,
    linkedQualityId: "QC-DR-000492-01",
    linkedRevisionCode: "R02",
  };
  const qcFail492: ProductionQualityRecord = {
    qualityId: "QC-DR-000492-01",
    doorCode: "DR-000492",
    inspectedAt: qcFail492Iso,
    inspectorName: "م. ناصر العتيبي (فحص الجودة)",
    result: "FAILED_REWORK",
    findingsAr: rework492.reasonAr,
    linkedReworkId: rework492.reworkId,
  };
  const ev492 = makeCompletedStationEvents({
    doorCode: "DR-000492",
    nowMs,
    stations: [
      { code: "CLADDING", actualMin: 15, endedMinsAgo: 310, actor: "م. فهد العنزي" },
      { code: "CUTTING", actualMin: 13, endedMinsAgo: 250, actor: "أ. سالم الدوسري" },
      { code: "AUTO_LINE", actualMin: 21, endedMinsAgo: 180, actor: "فني ماجد القحطاني" },
      { code: "FRAMES", actualMin: 16, endedMinsAgo: 120, actor: "فني سلطان الحربي" },
      { code: "PACKAGING", actualMin: 11, endedMinsAgo: 70, actor: "فني طارق الشمري" },
    ],
  });
  ev492.push(
    {
      eventId: "EVT-DR-000492-QC-FAIL",
      doorCode: "DR-000492",
      type: "QUALITY_FAILED",
      typeLabelAr: "رفض فحص الجودة — إحالة لإعادة العمل",
      stationCode: "QUALITY_CHECK",
      stationLabelAr: "فحص الجودة النهائي",
      actorName: qcFail492.inspectorName,
      timestamp: qcFail492Iso,
      startedAt: minAgo(nowMs, 48),
      endedAt: qcFail492Iso,
      actualMinutes: 6,
      referenceMinutes: 8,
      varianceMinutes: -2,
      resultAr: "مرفوض — إعادة عمل",
      notesAr: rework492.reasonAr,
    },
    {
      eventId: "EVT-DR-000492-RWK-START",
      doorCode: "DR-000492",
      type: "REWORK_ASSIGNED",
      typeLabelAr: "بدء إعادة العمل في التلبيس",
      stationCode: "CLADDING",
      stationLabelAr: "التلبيس",
      actorName: "م. فهد العنزي",
      timestamp: minAgo(nowMs, 11),
      startedAt: minAgo(nowMs, 11),
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: 17,
      varianceMinutes: null,
      resultAr: "إعادة عمل جارية",
      notesAr: rework492.decisionAr,
    }
  );
  pushDoor({
    ...ord42Base,
    doorCode: "DR-000492",
    lineId: "LN-03",
    modelCode: "GLASS-S",
    colorCode: "snow_white",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    locationKind: "station",
    locationStation: "CLADDING",
    enteredLocationAt: minAgo(nowMs, 14),
    lastProgressAt: minAgo(nowMs, 11),
    isStopped: false,
    isRework: true,
    qualityStatus: "FAILED_REWORK",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000492",
      stationCode: "CLADDING",
      elapsedActiveMin: 11,
      expectedMin: 17,
      enteredMinAgo: 14,
      nowMs,
      operators: ["م. فهد العنزي"],
    }),
    activeStop: null,
    activeRework: rework492,
    events: ev492,
    qualityRecords: [qcFail492],
  });

  // =========================================================================
  // 2. ORD-2026-0047 (شركة دار العمران) — OVERDUE + STALE + AUTO_LINE BOTTLENECK!
  //    (Scenarios 7 & 8!)
  // =========================================================================
  const ord47PastDue = hoursAgo(nowMs, 30); // Past planned delivery date -> LATE!
  const ord47Base = {
    orderCode: "ORD-2026-0047",
    customerName: "شركة دار العمران للتطوير",
    distributorName: "مؤسسة الأفق للأبواب",
    salesRepName: "سعد القحطاني",
    plannedDeliveryAt: ord47PastDue,
    specVersion: "SPEC-ORD47-V1",
    source: "SEEDED" as const,
  };

  // DR-000511: BOTH LATE (30h past plannedDeliveryAt) AND STALE (56h since last progress) in Q_TO_AUTO_LINE!
  const stale56Iso = hoursAgo(nowMs, 56);
  pushDoor({
    ...ord47Base,
    doorCode: "DR-000511",
    lineId: "LN-01",
    modelCode: "LINE-H",
    colorCode: "dark_walnut",
    widthMm: 950,
    heightMm: 2150,
    wallThicknessMm: 160,
    locationKind: "interstation_queue",
    locationStation: "AUTO_LINE",
    enteredLocationAt: stale56Iso,
    lastProgressAt: stale56Iso,
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: null,
    activeStop: null,
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000511",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 15, endedMinsAgo: 58 * 60, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 14, endedMinsAgo: 56 * 60 + 5, actor: "أ. سالم الدوسري" },
        ],
      }),
      {
        eventId: "EVT-DR-000511-Q-AUTO",
        doorCode: "DR-000511",
        type: "QUEUED_FOR_NEXT",
        typeLabelAr: "انتقال إلى طابور الخط الآلي",
        stationCode: "AUTO_LINE",
        stationLabelAr: "بانتظار الخط الآلي",
        actorName: "أ. سالم الدوسري",
        timestamp: stale56Iso,
        startedAt: null,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "منتظر منذ 56 ساعة",
        notesAr: "متوقف التقدم بانتظار إتاحة دور على الخط الآلي CNC (حالة ركود وتأخير تسليم).",
      },
    ],
    qualityRecords: [],
  });

  // DR-000512 & DR-000513: More doors queued before AUTO_LINE -> drives real Bottleneck pressure!
  for (const [idx, code] of (["DR-000512", "DR-000513"] as const).entries()) {
    const waitMins = 280 - idx * 55;
    pushDoor({
      ...ord47Base,
      doorCode: code,
      lineId: "LN-01",
      modelCode: "LINE-H",
      colorCode: "dark_walnut",
      widthMm: 950,
      heightMm: 2150,
      wallThicknessMm: 160,
      locationKind: "interstation_queue",
      locationStation: "AUTO_LINE",
      enteredLocationAt: minAgo(nowMs, waitMins),
      lastProgressAt: minAgo(nowMs, waitMins),
      isStopped: false,
      isRework: false,
      qualityStatus: "PENDING",
      delivered: false,
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      events: makeCompletedStationEvents({
        doorCode: code,
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 14, endedMinsAgo: waitMins + 55, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 15, endedMinsAgo: waitMins, actor: "أ. سالم الدوسري" },
        ],
      }),
      qualityRecords: [],
    });
  }

  // DR-000514: Running inside AUTO_LINE (also LATE because ORD-2026-0047 is past plannedDeliveryAt!)
  pushDoor({
    ...ord47Base,
    doorCode: "DR-000514",
    lineId: "LN-02",
    modelCode: "FLAT",
    colorCode: "charcoal_gray",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    locationKind: "station",
    locationStation: "AUTO_LINE",
    enteredLocationAt: minAgo(nowMs, 15),
    lastProgressAt: minAgo(nowMs, 12),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000514",
      stationCode: "AUTO_LINE",
      elapsedActiveMin: 12,
      expectedMin: 18,
      enteredMinAgo: 15,
      nowMs,
      operators: ["فني ماجد القحطاني"],
    }),
    activeStop: null,
    activeRework: null,
    events: makeCompletedStationEvents({
      doorCode: "DR-000514",
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 14, endedMinsAgo: 110, actor: "م. فهد العنزي" },
        { code: "CUTTING", actualMin: 12, endedMinsAgo: 65, actor: "أ. سالم الدوسري" },
      ],
    }),
    qualityRecords: [],
  });

  // =========================================================================
  // 3. ORD-2026-0056 (مشروع أبراج الياسمين السكنية — الشاشة 11 محطة القص)
  //    5 Doors in Cutting Queue (DR-000521..DR-000525) + 1 Cutting Rework (DR-000529)
  // =========================================================================
  const ord56Base = {
    orderCode: "ORD-2026-0056",
    customerName: "شركة الياسمين للتطوير العقاري",
    distributorName: "البيع المباشر — الرياض",
    salesRepName: "خالد العتيبي",
    plannedDeliveryAt: hoursAhead(nowMs, 96),
    specVersion: "SPEC-V1",
    source: "SEEDED" as const,
  };

  const ord56CuttingQueue: Array<{
    code: string;
    lineId: string;
    model: DoorModelCode;
    color: DoorColorCode;
    w: number;
    h: number;
    wall: number;
    dirCode: "right_push" | "right_pull" | "left_push" | "left_pull";
    dirAr: string;
    roomAr: string;
    noteAr: string | null;
    priority: "normal" | "high" | "urgent";
    waitMin: number;
  }> = [
    {
      code: "DR-000521",
      lineId: "LN-01",
      model: "FLAT",
      color: "light_oak",
      w: 900,
      h: 2100,
      wall: 150,
      dirCode: "right_push",
      dirAr: "يمين دفع",
      roomAr: "غرفة نوم 2",
      noteAr: "تنبيه: تحقق من المقاس المعتمد قبل تنفيذ القص.",
      priority: "high",
      waitMin: 52,
    },
    {
      code: "DR-000522",
      lineId: "LN-01",
      model: "LINE-H",
      color: "natural_teak",
      w: 1000,
      h: 2200,
      wall: 180,
      dirCode: "left_pull",
      dirAr: "يسار سحب",
      roomAr: "مجلس رئيسي",
      noteAr: "تنبيه: خطوط أفقية LINE-H — تأكد من مطابقة استقامة الطرف العلوي.",
      priority: "urgent",
      waitMin: 44,
    },
    {
      code: "DR-000523",
      lineId: "LN-02",
      model: "GLASS-S",
      color: "snow_white",
      w: 850,
      h: 2100,
      wall: 150,
      dirCode: "right_pull",
      dirAr: "يمين سحب",
      roomAr: "مكتب الدور الأول",
      noteAr: "تنبيه: باب بشريحة زجاج مصنفر — حافظ على هامش التفريغ الجانبي المعتمد.",
      priority: "normal",
      waitMin: 36,
    },
    {
      code: "DR-000524",
      lineId: "LN-02",
      model: "FLAT",
      color: "charcoal_gray",
      w: 950,
      h: 2150,
      wall: 160,
      dirCode: "left_push",
      dirAr: "يسار دفع",
      roomAr: "جناح الماستر",
      noteAr: null,
      priority: "normal",
      waitMin: 27,
    },
    {
      code: "DR-000525",
      lineId: "LN-03",
      model: "LINE-H",
      color: "dark_walnut",
      w: 900,
      h: 2100,
      wall: 150,
      dirCode: "right_push",
      dirAr: "يمين دفع",
      roomAr: "غرفة نوم 3",
      noteAr: "تحقق من نظافة حواف الجوز الداكن قبل تسليمه لطابور الخط الآلي.",
      priority: "normal",
      waitMin: 18,
    },
  ];

  for (const item of ord56CuttingQueue) {
    pushDoor({
      ...ord56Base,
      doorCode: item.code,
      lineId: item.lineId,
      modelCode: item.model,
      colorCode: item.color,
      widthMm: item.w,
      heightMm: item.h,
      wallThicknessMm: item.wall,
      openingDirectionCode: item.dirCode,
      openingDirectionAr: item.dirAr,
      roomLocationAr: item.roomAr,
      importantNoteAr: item.noteAr,
      priority: item.priority,
      locationKind: "interstation_queue",
      locationStation: "CUTTING",
      enteredLocationAt: minAgo(nowMs, item.waitMin),
      lastProgressAt: minAgo(nowMs, item.waitMin),
      isStopped: false,
      isRework: false,
      qualityStatus: "PENDING",
      delivered: false,
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      events: makeCompletedStationEvents({
        doorCode: item.code,
        nowMs,
        stations: [
          {
            code: "CLADDING",
            actualMin: 14,
            endedMinsAgo: item.waitMin,
            actor: "م. فهد العنزي",
          },
        ],
      }),
      qualityRecords: [],
    });
  }

  // DR-000529: Dedicated REWORK door queued for CUTTING (Scenario 9 — preserves ALL prior history + failed QC!)
  const qcFail529Iso = minAgo(nowMs, 35);
  const rework529: ProductionReworkRecord = {
    reworkId: "RWK-DR-000529-01",
    doorCode: "DR-000529",
    sourceEventId: "EVT-DR-000529-QC-FAIL",
    sourceStationOrGateAr: "فحص الجودة النهائي",
    reasonAr:
      "إعادة عمل بسبب عدم مطابقة المقاس — مطلوب إعادة القص وفق المواصفات المعتمدة.",
    targetStationCode: "CUTTING",
    decisionAr:
      "إعادة الباب إلى محطة القص لإعادة ضبط العرض إلى 900 مم بدقة دون محو السجل السابق ثم إعادة الفحص.",
    startedAt: qcFail529Iso,
    completedAt: null,
    resultAr: null,
    linkedQualityId: "QC-DR-000529-01",
    linkedRevisionCode: "SPEC-V1",
  };
  const qcFail529: ProductionQualityRecord = {
    qualityId: "QC-DR-000529-01",
    doorCode: "DR-000529",
    inspectedAt: qcFail529Iso,
    inspectorName: "م. ناصر العتيبي (فحص الجودة)",
    result: "FAILED_REWORK",
    findingsAr: rework529.reasonAr,
    linkedReworkId: rework529.reworkId,
  };
  const ev529 = makeCompletedStationEvents({
    doorCode: "DR-000529",
    nowMs,
    stations: [
      { code: "CLADDING", actualMin: 14, endedMinsAgo: 210, actor: "م. فهد العنزي" },
      { code: "CUTTING", actualMin: 13, endedMinsAgo: 170, actor: "أ. سالم الدوسري" },
      { code: "AUTO_LINE", actualMin: 19, endedMinsAgo: 120, actor: "فني ماجد القحطاني" },
      { code: "FRAMES", actualMin: 15, endedMinsAgo: 80, actor: "فني سلطان الحربي" },
      { code: "PACKAGING", actualMin: 10, endedMinsAgo: 50, actor: "فني طارق الشمري" },
    ],
  });
  ev529.push({
    eventId: "EVT-DR-000529-QC-FAIL",
    doorCode: "DR-000529",
    type: "QUALITY_FAILED",
    typeLabelAr: "رفض فحص الجودة — إحالة لإعادة القص",
    stationCode: "QUALITY_CHECK",
    stationLabelAr: "فحص الجودة النهائي",
    actorName: qcFail529.inspectorName,
    timestamp: qcFail529Iso,
    startedAt: minAgo(nowMs, 41),
    endedAt: qcFail529Iso,
    actualMinutes: 6,
    referenceMinutes: 8,
    varianceMinutes: -2,
    resultAr: "مرفوض — إعادة عمل بالقص",
    notesAr: rework529.reasonAr,
  });
  pushDoor({
    ...ord56Base,
    doorCode: "DR-000529",
    lineId: "LN-03",
    modelCode: "LINE-H",
    colorCode: "light_oak",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    openingDirectionCode: "left_push",
    openingDirectionAr: "يسار دفع",
    roomLocationAr: "صالة الدور الثاني",
    importantNoteAr:
      "تنبيه إعادة عمل: راجع عرض الحافة الجانبية بمقياس الليزر قبل اعتماد إكمال القص.",
    priority: "urgent",
    locationKind: "interstation_queue",
    locationStation: "CUTTING",
    enteredLocationAt: minAgo(nowMs, 15),
    lastProgressAt: qcFail529Iso,
    isStopped: false,
    isRework: true,
    qualityStatus: "FAILED_REWORK",
    delivered: false,
    currentOperation: null,
    activeStop: null,
    activeRework: rework529,
    events: ev529,
    qualityRecords: [qcFail529],
  });

  // =========================================================================
  // 4. ORD-2026-0051 (مشاريع النخبة السكنية) — ACTIVE ACROSS ALL 5 STATIONS + QUEUES!
  // =========================================================================
  const ord51Base = {
    orderCode: "ORD-2026-0051",
    customerName: "مشاريع النخبة السكنية",
    distributorName: "البيع المباشر — الرياض",
    salesRepName: "خالد العتيبي",
    plannedDeliveryAt: hoursAhead(nowMs, 120),
    specVersion: "SPEC-ORD51-V1",
    source: "SEEDED" as const,
  };

  // Running in CLADDING (normal progress 7/14 min — DR-000539 keeps CLADDING active while DR-000531..533 serve Screen 12 QC Queue!)
  pushDoor({
    ...ord51Base,
    doorCode: "DR-000539",
    lineId: "LN-01",
    modelCode: "FLAT",
    colorCode: "light_oak",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    openingDirectionCode: "right_push",
    openingDirectionAr: "يمين دفع",
    roomLocationAr: "غرفة نوم 1",
    importantNoteAr: null,
    priority: "normal",
    locationKind: "station",
    locationStation: "CLADDING",
    enteredLocationAt: minAgo(nowMs, 9),
    lastProgressAt: minAgo(nowMs, 7),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000539",
      stationCode: "CLADDING",
      elapsedActiveMin: 7,
      expectedMin: 14,
      enteredMinAgo: 9,
      nowMs,
      operators: ["م. فهد العنزي", "عامل خالد الحارثي"],
    }),
    activeStop: null,
    activeRework: null,
    events: [
      {
        eventId: "EVT-DR-000539-CLAD-START",
        doorCode: "DR-000539",
        type: "OPERATION_STARTED",
        typeLabelAr: "بدء العمل بالمحطة",
        stationCode: "CLADDING",
        stationLabelAr: "التلبيس",
        actorName: "م. فهد العنزي",
        timestamp: minAgo(nowMs, 7),
        startedAt: minAgo(nowMs, 7),
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: 14,
        varianceMinutes: null,
        resultAr: "قيد التنفيذ",
        notesAr: "تلبيس بلوط فاتح حرارياً بدرجة ضغط قياسية.",
      },
    ],
    qualityRecords: [],
  });

  // Running in CUTTING (normal 6/12 min — also tests restoring an already-active cutting op!)
  pushDoor({
    ...ord51Base,
    doorCode: "DR-000534",
    lineId: "LN-01",
    modelCode: "FLAT",
    colorCode: "charcoal_gray",
    widthMm: 850,
    heightMm: 2100,
    wallThicknessMm: 140,
    openingDirectionCode: "left_pull",
    openingDirectionAr: "يسار سحب",
    roomLocationAr: "غرفة المعيشة",
    importantNoteAr: "تحقق من زاوية القص 90 درجة بدقة.",
    priority: "normal",
    locationKind: "station",
    locationStation: "CUTTING",
    enteredLocationAt: minAgo(nowMs, 8),
    lastProgressAt: minAgo(nowMs, 6),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000534",
      stationCode: "CUTTING",
      elapsedActiveMin: 6,
      expectedMin: 12,
      enteredMinAgo: 8,
      nowMs,
      operators: ["أحمد الحربي"],
    }),
    activeStop: null,
    activeRework: null,
    events: makeCompletedStationEvents({
      doorCode: "DR-000534",
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 14, endedMinsAgo: 45, actor: "م. فهد العنزي" },
      ],
    }),
    qualityRecords: [],
  });

  // Waiting in Q_TO_FRAMES (2 doors)
  for (const [idx, code] of (["DR-000535", "DR-000536"] as const).entries()) {
    const mins = 72 - idx * 25;
    pushDoor({
      ...ord51Base,
      doorCode: code,
      lineId: "LN-02",
      modelCode: "LINE-H",
      colorCode: "natural_teak",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      openingDirectionCode: idx === 0 ? "right_push" : "left_push",
      openingDirectionAr: idx === 0 ? "يمين دفع" : "يسار دفع",
      roomLocationAr: idx === 0 ? "ممر علوي 1" : "ممر علوي 2",
      importantNoteAr: null,
      priority: "normal",
      locationKind: "interstation_queue",
      locationStation: "FRAMES",
      enteredLocationAt: minAgo(nowMs, mins),
      lastProgressAt: minAgo(nowMs, mins),
      isStopped: false,
      isRework: false,
      qualityStatus: "PENDING",
      delivered: false,
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      events: makeCompletedStationEvents({
        doorCode: code,
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 14, endedMinsAgo: mins + 95, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 14, endedMinsAgo: mins + 55, actor: "أ. سالم الدوسري" },
          { code: "AUTO_LINE", actualMin: 23, endedMinsAgo: mins, actor: "فني ماجد القحطاني" },
        ],
      }),
      qualityRecords: [],
    });
  }

  // Waiting in Q_TO_PACKAGING (2 doors)
  for (const [idx, code] of (["DR-000537", "DR-000538"] as const).entries()) {
    const mins = 40 - idx * 14;
    pushDoor({
      ...ord51Base,
      doorCode: code,
      lineId: "LN-02",
      modelCode: "FLAT",
      colorCode: "snow_white",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      openingDirectionCode: "right_pull",
      openingDirectionAr: "يمين سحب",
      roomLocationAr: idx === 0 ? "غرفة ضيوف 1" : "غرفة ضيوف 2",
      importantNoteAr: null,
      priority: "normal",
      locationKind: "interstation_queue",
      locationStation: "PACKAGING",
      enteredLocationAt: minAgo(nowMs, mins),
      lastProgressAt: minAgo(nowMs, mins),
      isStopped: false,
      isRework: false,
      qualityStatus: "PENDING",
      delivered: false,
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      events: makeCompletedStationEvents({
        doorCode: code,
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 13, endedMinsAgo: mins + 120, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 12, endedMinsAgo: mins + 90, actor: "أ. سالم الدوسري" },
          { code: "AUTO_LINE", actualMin: 21, endedMinsAgo: mins + 50, actor: "فني ماجد القحطاني" },
          { code: "FRAMES", actualMin: 15, endedMinsAgo: mins, actor: "فني سلطان الحربي" },
        ],
      }),
      qualityRecords: [],
    });
  }

  // =========================================================================
  // 4. ORD-2026-0052 (فنادق الدرعية) — PACKAGING + QUALITY QUEUE (Scenarios 14 & 15!)
  // =========================================================================
  const ord52Base = {
    orderCode: "ORD-2026-0052",
    customerName: "شركة فنادق الدرعية للضيافة",
    distributorName: "معرض الأبواب الحديثة — جدة",
    salesRepName: "عمر الغامدي",
    plannedDeliveryAt: hoursAhead(nowMs, 48),
    specVersion: "SPEC-ORD52-V2",
    source: "SEEDED" as const,
  };

  // Running in PACKAGING (Scenario 14 ready to complete -> moves to Quality Queue!)
  pushDoor({
    ...ord52Base,
    doorCode: "DR-000540",
    lineId: "LN-01",
    modelCode: "FLAT",
    colorCode: "dark_walnut",
    widthMm: 1000,
    heightMm: 2200,
    wallThicknessMm: 180,
    locationKind: "station",
    locationStation: "PACKAGING",
    enteredLocationAt: minAgo(nowMs, 6),
    lastProgressAt: minAgo(nowMs, 5),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000540",
      stationCode: "PACKAGING",
      elapsedActiveMin: 5,
      expectedMin: 10,
      enteredMinAgo: 6,
      nowMs,
      operators: ["فني طارق الشمري"],
    }),
    activeStop: null,
    activeRework: null,
    events: makeCompletedStationEvents({
      doorCode: "DR-000540",
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 15, endedMinsAgo: 140, actor: "م. فهد العنزي" },
        { code: "CUTTING", actualMin: 12, endedMinsAgo: 105, actor: "أ. سالم الدوسري" },
        { code: "AUTO_LINE", actualMin: 19, endedMinsAgo: 65, actor: "فني ماجد القحطاني" },
        { code: "FRAMES", actualMin: 16, endedMinsAgo: 25, actor: "فني سلطان الحربي" },
      ],
    }),
    qualityRecords: [],
  });

  // 3 Doors waiting in QUALITY_QUEUE (Scenario 15 ready for QC Pass -> Ready OR QC Fail -> Rework!)
  for (const [idx, code] of (["DR-000541", "DR-000542", "DR-000543"] as const).entries()) {
    const mins = 95 - idx * 24;
    const evts = makeCompletedStationEvents({
      doorCode: code,
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 14, endedMinsAgo: mins + 135, actor: "م. فهد العنزي" },
        { code: "CUTTING", actualMin: 13, endedMinsAgo: mins + 100, actor: "أ. سالم الدوسري" },
        { code: "AUTO_LINE", actualMin: 21, endedMinsAgo: mins + 65, actor: "فني ماجد القحطاني" },
        { code: "FRAMES", actualMin: 15, endedMinsAgo: mins + 30, actor: "فني سلطان الحربي" },
        { code: "PACKAGING", actualMin: 10, endedMinsAgo: mins + 2, actor: "فني طارق الشمري" },
      ],
    });
    evts.push({
      eventId: `EVT-${code}-QC-WAIT`,
      doorCode: code,
      type: "QUALITY_QUEUED",
      typeLabelAr: "إحالة إلى بوابة فحص الجودة النهائي",
      stationCode: "QUALITY_CHECK",
      stationLabelAr: "بانتظار فحص الجودة",
      actorName: "فني طارق الشمري",
      timestamp: minAgo(nowMs, mins),
      startedAt: null,
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: null,
      varianceMinutes: null,
      resultAr: "بانتظار فحص الجودة",
      notesAr: "اكتمل التغليف النهائي وبانتظار اعتماد مفتش الجودة قبل النقل إلى جاهز.",
    });

    pushDoor({
      ...ord52Base,
      doorCode: code,
      lineId: "LN-01",
      modelCode: idx === 2 ? "GLASS-S" : "LINE-H",
      colorCode: idx === 2 ? "snow_white" : "dark_walnut",
      widthMm: 950,
      heightMm: 2200,
      wallThicknessMm: 160,
      locationKind: "quality_queue",
      locationStation: null,
      enteredLocationAt: minAgo(nowMs, mins),
      lastProgressAt: minAgo(nowMs, mins),
      isStopped: false,
      isRework: false,
      qualityStatus: "PENDING",
      delivered: false,
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      events: evts,
      qualityRecords: [],
    });
  }

  // =========================================================================
  // 5. ORD-2026-0057 (مجموعة الواحة العقارية) — EXTRA VARIETY + READY DOORS
  // =========================================================================
  const ord57Base = {
    orderCode: "ORD-2026-0057",
    customerName: "مجموعة الواحة العقارية",
    distributorName: "البيع المباشر — الدمام",
    salesRepName: "سعد القحطاني",
    plannedDeliveryAt: hoursAhead(nowMs, 72),
    specVersion: "SPEC-ORD57-V1",
    source: "SEEDED" as const,
  };

  // Running in FRAMES (normal 6/15 min)
  pushDoor({
    ...ord57Base,
    doorCode: "DR-000561",
    lineId: "LN-01",
    modelCode: "GLASS-S",
    colorCode: "charcoal_gray",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    locationKind: "station",
    locationStation: "FRAMES",
    enteredLocationAt: minAgo(nowMs, 8),
    lastProgressAt: minAgo(nowMs, 6),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000561",
      stationCode: "FRAMES",
      elapsedActiveMin: 6,
      expectedMin: 15,
      enteredMinAgo: 8,
      nowMs,
      operators: ["فني سلطان الحربي"],
    }),
    activeStop: null,
    activeRework: null,
    events: makeCompletedStationEvents({
      doorCode: "DR-000561",
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 14, endedMinsAgo: 115, actor: "م. فهد العنزي" },
        { code: "CUTTING", actualMin: 12, endedMinsAgo: 80, actor: "أ. سالم الدوسري" },
        { code: "AUTO_LINE", actualMin: 20, endedMinsAgo: 40, actor: "فني ماجد القحطاني" },
      ],
    }),
    qualityRecords: [],
  });

  // 2 Ready Doors from ORD-2026-0057 (QC passed, undelivered)
  for (const [idx, code] of (["DR-000562", "DR-000563"] as const).entries()) {
    const doneAt = hoursAgo(nowMs, 4 + idx * 2);
    const qcRec: ProductionQualityRecord = {
      qualityId: `QC-${code}-01`,
      doorCode: code,
      inspectedAt: doneAt,
      inspectorName: "م. ناصر العتيبي (فحص الجودة)",
      result: "PASSED",
      findingsAr: "مطابقة تامة للفحص النهائي.",
      linkedReworkId: null,
    };
    pushDoor({
      ...ord57Base,
      doorCode: code,
      lineId: "LN-01",
      modelCode: "FLAT",
      colorCode: "charcoal_gray",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      locationKind: "ready",
      locationStation: null,
      enteredLocationAt: doneAt,
      lastProgressAt: doneAt,
      isStopped: false,
      isRework: false,
      qualityStatus: "PASSED",
      delivered: false,
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      events: [
        ...makeCompletedStationEvents({
          doorCode: code,
          nowMs,
          stations: [
            { code: "CLADDING", actualMin: 14, endedMinsAgo: 400 + idx * 60, actor: "م. فهد العنزي" },
            { code: "CUTTING", actualMin: 11, endedMinsAgo: 350 + idx * 60, actor: "أ. سالم الدوسري" },
            { code: "AUTO_LINE", actualMin: 18, endedMinsAgo: 310 + idx * 60, actor: "فني ماجد القحطاني" },
            { code: "FRAMES", actualMin: 14, endedMinsAgo: 280 + idx * 60, actor: "فني سلطان الحربي" },
            { code: "PACKAGING", actualMin: 9, endedMinsAgo: 255 + idx * 60, actor: "فني طارق الشمري" },
          ],
        }),
        {
          eventId: `EVT-${code}-QC-PASS`,
          doorCode: code,
          type: "QUALITY_PASSED",
          typeLabelAr: "قبول فحص الجودة النهائي",
          stationCode: "QUALITY_CHECK",
          stationLabelAr: "فحص الجودة النهائي",
          actorName: qcRec.inspectorName,
          timestamp: doneAt,
          startedAt: null,
          endedAt: doneAt,
          actualMinutes: 6,
          referenceMinutes: 8,
          varianceMinutes: -2,
          resultAr: "مقبول",
          notesAr: qcRec.findingsAr,
        },
      ],
      qualityRecords: [qcRec],
    });
  }

  // =========================================================================
  // 6. SCREEN 12 QUALITY CONTROL & REWORK QUEUE DOORS (ORD-2026-0057 / SPEC-V1)
  //    - DR-000531 (FIFO #1, 124m wait — Scenario 1, 2, 15 hero door)
  //    - DR-000532 (84m wait — Scenario 3 & 5 dimension / multi-defect candidate)
  //    - DR-000533 (58m wait — Scenario 4 packaging-only defect candidate)
  //    - DR-000564 (32m wait — Scenario 9 REINSPECTION Attempt #2 after completed Cutting rework!)
  //    - DR-000566 (22m wait — Scenario 10 REINSPECTION Attempt #2 for repeat-fail test!)
  //    - DR-000565 (48m — QUALITY HOLD awaiting rework plan approval!)
  // =========================================================================
  const ord57QcBase = {
    ...ord57Base,
    specVersion: "SPEC-V1",
  };

  const qcFreshDoors: Array<{
    code: string;
    lineId: string;
    model: DoorModelCode;
    color: DoorColorCode;
    w: number;
    h: number;
    wall: number;
    dirCode: "right_push" | "right_pull" | "left_push" | "left_pull";
    dirAr: string;
    frameSpecAr: string;
    lockSpecAr: string;
    roomAr: string;
    priority: "normal" | "high" | "urgent";
    waitMin: number;
  }> = [
    {
      code: "DR-000531",
      lineId: "LN-01",
      model: "FLAT",
      color: "light_oak",
      w: 900,
      h: 2100,
      wall: 150,
      dirCode: "right_push",
      dirAr: "يمين دفع",
      frameSpecAr: "حلق WPC كامل لجدار 150 مم + برواز تلسكوبي جهتين + ربر عزل صوتي",
      lockSpecAr: "قفل سلندر سنديان مطفي + 3 مفصلات ستانلس 304",
      roomAr: "جناح الماستر — الدور الأول",
      priority: "high",
      waitMin: 124,
    },
    {
      code: "DR-000532",
      lineId: "LN-02",
      model: "LINE-H",
      color: "natural_teak",
      w: 1000,
      h: 2200,
      wall: 180,
      dirCode: "left_push",
      dirAr: "يسار دفع",
      frameSpecAr: "حلق WPC معزز لجدار 180 مم + برواز عريض 8 سم + ربر مانع غبار",
      lockSpecAr: "قفل خدمة شاقة أسود مطفي + 3 مفصلات هفي ديوتي 304",
      roomAr: "المجلس الرئيسي — الأرضي",
      priority: "urgent",
      waitMin: 84,
    },
    {
      code: "DR-000533",
      lineId: "LN-03",
      model: "GLASS-S",
      color: "snow_white",
      w: 850,
      h: 2100,
      wall: 150,
      dirCode: "right_pull",
      dirAr: "يمين سحب",
      frameSpecAr: "حلق WPC كامل لجدار 150 مم + شريحة زجاج أمان مصنفر 6 مم",
      lockSpecAr: "قفل مغناطيسي صامت ستانلس + 3 مفصلات 304",
      roomAr: "مكتب الاستقبال",
      priority: "normal",
      waitMin: 58,
    },
  ];

  for (const item of qcFreshDoors) {
    const evts = makeCompletedStationEvents({
      doorCode: item.code,
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 14, endedMinsAgo: item.waitMin + 135, actor: "م. فهد العنزي" },
        { code: "CUTTING", actualMin: 12, endedMinsAgo: item.waitMin + 105, actor: "أحمد الحربي" },
        { code: "AUTO_LINE", actualMin: 19, endedMinsAgo: item.waitMin + 65, actor: "فني ماجد القحطاني" },
        { code: "FRAMES", actualMin: 15, endedMinsAgo: item.waitMin + 30, actor: "فني سلطان الحربي" },
        { code: "PACKAGING", actualMin: 10, endedMinsAgo: item.waitMin + 2, actor: "فني طارق الشمري" },
      ],
    });
    evts.push({
      eventId: `EVT-${item.code}-QC-WAIT`,
      doorCode: item.code,
      type: "QUALITY_QUEUED",
      typeLabelAr: "دخول طابور فحص الجودة النهائي",
      stationCode: "QUALITY_CHECK",
      stationLabelAr: "بانتظار فحص الجودة",
      actorName: "فني طارق الشمري",
      timestamp: minAgo(nowMs, item.waitMin),
      startedAt: null,
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: null,
      varianceMinutes: null,
      resultAr: "بانتظار الفحص الأولي",
      notesAr: "اكتمل التغليف النهائي ودخل الباب طابور بوابة الجودة (FIFO).",
    });

    pushDoor({
      ...ord57QcBase,
      doorCode: item.code,
      lineId: item.lineId,
      modelCode: item.model,
      colorCode: item.color,
      widthMm: item.w,
      heightMm: item.h,
      wallThicknessMm: item.wall,
      openingDirectionCode: item.dirCode,
      openingDirectionAr: item.dirAr,
      frameSpecAr: item.frameSpecAr,
      lockSpecAr: item.lockSpecAr,
      roomLocationAr: item.roomAr,
      importantNoteAr: null,
      priority: item.priority,
      locationKind: "quality_queue",
      locationStation: null,
      enteredLocationAt: minAgo(nowMs, item.waitMin),
      lastProgressAt: minAgo(nowMs, item.waitMin),
      isStopped: false,
      isRework: false,
      qualityStatus: "PENDING",
      delivered: false,
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      events: evts,
      qualityRecords: [],
    });
  }

  // DR-000564: REINSPECTION Attempt #2 (Previously failed QC for width mismatch -> completed Cutting..Packaging rework -> back in quality_queue!)
  const qcFail564Iso = minAgo(nowMs, 260);
  const ev564 = [
    ...makeCompletedStationEvents({
      doorCode: "DR-000564",
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 14, endedMinsAgo: 460, actor: "م. فهد العنزي" },
        { code: "CUTTING", actualMin: 13, endedMinsAgo: 415, actor: "أحمد الحربي" },
        { code: "AUTO_LINE", actualMin: 19, endedMinsAgo: 370, actor: "فني ماجد القحطاني" },
        { code: "FRAMES", actualMin: 15, endedMinsAgo: 325, actor: "فني سلطان الحربي" },
        { code: "PACKAGING", actualMin: 10, endedMinsAgo: 285, actor: "فني طارق الشمري" },
      ],
    }),
    {
      eventId: "EVT-DR-000564-QC-FAIL-1",
      doorCode: "DR-000564",
      type: "QUALITY_FAILED" as const,
      typeLabelAr: "رفض فحص الجودة (المحاولة 1) — إحالة لإعادة القص",
      stationCode: "QUALITY_CHECK" as const,
      stationLabelAr: "فحص الجودة النهائي",
      actorName: "م. ناصر العتيبي",
      timestamp: qcFail564Iso,
      startedAt: minAgo(nowMs, 268),
      endedAt: qcFail564Iso,
      actualMinutes: 8,
      referenceMinutes: 8,
      varianceMinutes: 0,
      resultAr: "مرفوض — إعادة عمل",
      notesAr: "عرض غير مطابق للمواصفات (894 مم بدل 900 مم المعتمد) — إحالة لخطة إعادة عمل من القص.",
    },
    {
      eventId: "EVT-DR-000564-RWK-CUT-DONE",
      doorCode: "DR-000564",
      type: "OPERATION_COMPLETED" as const,
      typeLabelAr: "إكمال إعادة القص (دورة RWKP-2026-0011)",
      stationCode: "CUTTING" as const,
      stationLabelAr: "القص",
      actorName: "أحمد الحربي",
      timestamp: minAgo(nowMs, 180),
      startedAt: minAgo(nowMs, 195),
      endedAt: minAgo(nowMs, 180),
      actualMinutes: 15,
      referenceMinutes: 14,
      varianceMinutes: 1,
      resultAr: "مكتملة (إعادة عمل)",
      notesAr: "إعادة ضبط القص بدقة 900 مم وفق اللقطة المعتمدة SPEC-V1.",
    },
    {
      eventId: "EVT-DR-000564-RWK-AUTO-DONE",
      doorCode: "DR-000564",
      type: "OPERATION_COMPLETED" as const,
      typeLabelAr: "إكمال إعادة الخط الآلي",
      stationCode: "AUTO_LINE" as const,
      stationLabelAr: "الخط الآلي",
      actorName: "فني ماجد القحطاني",
      timestamp: minAgo(nowMs, 130),
      startedAt: minAgo(nowMs, 150),
      endedAt: minAgo(nowMs, 130),
      actualMinutes: 20,
      referenceMinutes: 20,
      varianceMinutes: 0,
      resultAr: "مكتملة (إعادة عمل)",
      notesAr: "إعادة فحص وتشكيل مجاري CNC بعد القص.",
    },
    {
      eventId: "EVT-DR-000564-RWK-FRM-DONE",
      doorCode: "DR-000564",
      type: "OPERATION_COMPLETED" as const,
      typeLabelAr: "إكمال إعادة الحلوق والبراويز",
      stationCode: "FRAMES" as const,
      stationLabelAr: "الحلوق والبراويز",
      actorName: "فني سلطان الحربي",
      timestamp: minAgo(nowMs, 80),
      startedAt: minAgo(nowMs, 96),
      endedAt: minAgo(nowMs, 80),
      actualMinutes: 16,
      referenceMinutes: 15,
      varianceMinutes: 1,
      resultAr: "مكتملة (إعادة عمل)",
      notesAr: "مطابقة الحلق والمفصلات للعرض المصحح.",
    },
    {
      eventId: "EVT-DR-000564-RWK-PKG-DONE",
      doorCode: "DR-000564",
      type: "OPERATION_COMPLETED" as const,
      typeLabelAr: "إكمال إعادة التغليف",
      stationCode: "PACKAGING" as const,
      stationLabelAr: "التغليف",
      actorName: "فني طارق الشمري",
      timestamp: minAgo(nowMs, 35),
      startedAt: minAgo(nowMs, 45),
      endedAt: minAgo(nowMs, 35),
      actualMinutes: 10,
      referenceMinutes: 10,
      varianceMinutes: 0,
      resultAr: "مكتملة (إعادة عمل)",
      notesAr: "إعادة تغليف كامل وتثبيت ملصق QR.",
    },
    {
      eventId: "EVT-DR-000564-REINSP-WAIT",
      doorCode: "DR-000564",
      type: "QUALITY_QUEUED" as const,
      typeLabelAr: "عودة لطابور إعادة الفحص بعد اكتمال المعالجة",
      stationCode: "QUALITY_CHECK" as const,
      stationLabelAr: "بانتظار إعادة فحص الجودة",
      actorName: "فني طارق الشمري",
      timestamp: minAgo(nowMs, 32),
      startedAt: null,
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: null,
      varianceMinutes: null,
      resultAr: "بانتظار إعادة الفحص (المحاولة 2)",
      notesAr: "اكتملت خطة إعادة العمل RWKP-2026-0011 والباب جاهز لمحاولة الفحص الثانية.",
    },
  ];
  pushDoor({
    ...ord57QcBase,
    doorCode: "DR-000564",
    lineId: "LN-02",
    modelCode: "LINE-H",
    colorCode: "charcoal_gray",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    openingDirectionCode: "left_push",
    openingDirectionAr: "يسار دفع",
    frameSpecAr: "حلق WPC كامل لجدار 150 مم + برواز تلسكوبي",
    lockSpecAr: "قفل سلندر أسود مطفي + 3 مفصلات 304",
    roomLocationAr: "غرفة الاجتماعات 2",
    importantNoteAr: "إعادة فحص بعد معالجة عرض الضلفة (خطة RWKP-2026-0011).",
    priority: "urgent",
    locationKind: "quality_queue",
    locationStation: null,
    enteredLocationAt: minAgo(nowMs, 32),
    lastProgressAt: minAgo(nowMs, 32),
    isStopped: false,
    isRework: false,
    qualityStatus: "FAILED_REWORK",
    delivered: false,
    currentOperation: null,
    activeStop: null,
    activeRework: null,
    events: ev564,
    qualityRecords: [
      {
        qualityId: "QINSP-2026-0041",
        doorCode: "DR-000564",
        inspectedAt: qcFail564Iso,
        inspectorName: "م. ناصر العتيبي",
        result: "FAILED_REWORK",
        findingsAr: "عرض غير مطابق للمواصفات (894 مم بدل 900 مم) — إعادة عمل من القص.",
        linkedReworkId: "RWKP-2026-0011",
      },
    ],
  });

  // DR-000566: Second REINSPECTION Attempt #2 (For Scenario 10 repeat-fail testing!)
  const qcFail566Iso = minAgo(nowMs, 240);
  pushDoor({
    ...ord57QcBase,
    doorCode: "DR-000566",
    lineId: "LN-03",
    modelCode: "FLAT",
    colorCode: "dark_walnut",
    widthMm: 950,
    heightMm: 2150,
    wallThicknessMm: 160,
    openingDirectionCode: "right_pull",
    openingDirectionAr: "يمين سحب",
    frameSpecAr: "حلق WPC لجدار 160 مم + برواز تلسكوبي",
    lockSpecAr: "قفل قياسي سنديان + 3 مفصلات 304",
    roomLocationAr: "غرفة نوم الضيوف",
    importantNoteAr: "إعادة فحص بعد إعادة التلبيس (خطة RWKP-2026-0012).",
    priority: "high",
    locationKind: "quality_queue",
    locationStation: null,
    enteredLocationAt: minAgo(nowMs, 22),
    lastProgressAt: minAgo(nowMs, 22),
    isStopped: false,
    isRework: false,
    qualityStatus: "FAILED_REWORK",
    delivered: false,
    currentOperation: null,
    activeStop: null,
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000566",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 15, endedMinsAgo: 420, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 12, endedMinsAgo: 380, actor: "أحمد الحربي" },
          { code: "AUTO_LINE", actualMin: 18, endedMinsAgo: 340, actor: "فني ماجد القحطاني" },
          { code: "FRAMES", actualMin: 15, endedMinsAgo: 300, actor: "فني سلطان الحربي" },
          { code: "PACKAGING", actualMin: 10, endedMinsAgo: 265, actor: "فني طارق الشمري" },
        ],
      }),
      {
        eventId: "EVT-DR-000566-QC-FAIL-1",
        doorCode: "DR-000566",
        type: "QUALITY_FAILED",
        typeLabelAr: "رفض فحص الجودة (المحاولة 1) — عيب تلبيس",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "فحص الجودة النهائي",
        actorName: "م. راشد القحطاني",
        timestamp: qcFail566Iso,
        startedAt: minAgo(nowMs, 248),
        endedAt: qcFail566Iso,
        actualMinutes: 8,
        referenceMinutes: 8,
        varianceMinutes: 0,
        resultAr: "مرفوض — إعادة عمل",
        notesAr: "فقاعات في طبقة التلبيس الجوز الداكن بالزاوية السفلية.",
      },
      {
        eventId: "EVT-DR-000566-RWK-PKG-DONE",
        doorCode: "DR-000566",
        type: "OPERATION_COMPLETED",
        typeLabelAr: "إكمال دورة إعادة العمل والتغليف",
        stationCode: "PACKAGING",
        stationLabelAr: "التغليف",
        actorName: "فني طارق الشمري",
        timestamp: minAgo(nowMs, 24),
        startedAt: minAgo(nowMs, 34),
        endedAt: minAgo(nowMs, 24),
        actualMinutes: 10,
        referenceMinutes: 10,
        varianceMinutes: 0,
        resultAr: "مكتملة (إعادة عمل)",
        notesAr: "اكتملت إعادة التلبيس والمراحل اللاحقة وعاد للتغليف.",
      },
      {
        eventId: "EVT-DR-000566-REINSP-WAIT",
        doorCode: "DR-000566",
        type: "QUALITY_QUEUED",
        typeLabelAr: "دخول طابور إعادة الفحص",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "بانتظار إعادة فحص الجودة",
        actorName: "فني طارق الشمري",
        timestamp: minAgo(nowMs, 22),
        startedAt: null,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "بانتظار إعادة الفحص (المحاولة 2)",
        notesAr: "جاهز لإعادة الفحص بعد إتمام خطة RWKP-2026-0012.",
      },
    ],
    qualityRecords: [
      {
        qualityId: "QINSP-2026-0043",
        doorCode: "DR-000566",
        inspectedAt: qcFail566Iso,
        inspectorName: "م. راشد القحطاني",
        result: "FAILED_REWORK",
        findingsAr: "فقاعات في طبقة التلبيس بالزاوية السفلية — إعادة عمل من التلبيس.",
        linkedReworkId: "RWKP-2026-0012",
      },
    ],
  });

  // DR-000565: QUALITY HOLD (Failed QC with 2 defects, awaiting manager approval of PROPOSED rework plan!)
  const qcFail565Iso = minAgo(nowMs, 48);
  pushDoor({
    ...ord57QcBase,
    doorCode: "DR-000565",
    lineId: "LN-03",
    modelCode: "GLASS-S",
    colorCode: "light_oak",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    openingDirectionCode: "left_pull",
    openingDirectionAr: "يسار سحب",
    frameSpecAr: "حلق WPC كامل لجدار 150 مم + شريحة زجاج مصنفر",
    lockSpecAr: "قفل مغناطيسي ستانلس + 3 مفصلات 304",
    roomLocationAr: "صالة الاستقبال — الدور الثاني",
    importantNoteAr: "محجوز جودة — بانتظار اعتماد خطة إعادة العمل المقترحة RWKP-2026-0013.",
    priority: "high",
    locationKind: "quality_hold",
    locationStation: null,
    enteredLocationAt: qcFail565Iso,
    lastProgressAt: qcFail565Iso,
    isStopped: true,
    isRework: false,
    qualityStatus: "FAILED_REWORK",
    delivered: false,
    currentOperation: null,
    activeStop: {
      stopId: "STP-QH-DR-000565",
      doorCode: "DR-000565",
      stationCode: "PACKAGING",
      reasonCode: "QUALITY_ISSUE",
      reasonAr: "حجز جودة — بانتظار اعتماد خطة معالجة عدم المطابقة (خدوش سطحية + حماية حواف التغليف)",
      startedAt: qcFail565Iso,
      endedAt: null,
      recordedBy: "م. ناصر العتيبي",
      resolvedBy: null,
      resolutionNoteAr: null,
      requiresManagerApproval: true,
      escalatedAt: null,
    },
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000565",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 14, endedMinsAgo: 220, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 12, endedMinsAgo: 185, actor: "أحمد الحربي" },
          { code: "AUTO_LINE", actualMin: 20, endedMinsAgo: 145, actor: "فني ماجد القحطاني" },
          { code: "FRAMES", actualMin: 16, endedMinsAgo: 105, actor: "فني سلطان الحربي" },
          { code: "PACKAGING", actualMin: 10, endedMinsAgo: 70, actor: "فني طارق الشمري" },
        ],
      }),
      {
        eventId: "EVT-DR-000565-QC-HOLD",
        doorCode: "DR-000565",
        type: "QUALITY_FAILED",
        typeLabelAr: "رفض جودة — حجز بانتظار اعتماد خطة المعالجة",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "حجز الجودة",
        actorName: "م. ناصر العتيبي",
        timestamp: qcFail565Iso,
        startedAt: minAgo(nowMs, 56),
        endedAt: qcFail565Iso,
        actualMinutes: 8,
        referenceMinutes: 8,
        varianceMinutes: 0,
        resultAr: "حجز جودة",
        notesAr: "رصد عيبين (خدوش سطحية + نقص حماية حواف التغليف) — خطة RWKP-2026-0013 مقترحة بانتظار الاعتماد.",
      },
    ],
    qualityRecords: [
      {
        qualityId: "QINSP-2026-0042",
        doorCode: "DR-000565",
        inspectedAt: qcFail565Iso,
        inspectorName: "م. ناصر العتيبي",
        result: "FAILED_REWORK",
        findingsAr: "خدوش سطحية واضحة + حماية حواف غير مكتملة (بانتظار اعتماد خطة RWKP-2026-0013).",
        linkedReworkId: "RWKP-2026-0013",
      },
    ],
  });

  // =========================================================================
  // 7. SCREEN 13 PRODUCTION DELAYS & SCAN INACTIVITY SCENARIO DOORS
  //    (ORD-2026-0058 & ORD-2026-0059 — Covers ALL 16 mandatory scenarios without
  //     altering ORD-2026-0042, Cutting Queue FIFO, or QC Queue FIFO #1!)
  // =========================================================================
  const ord58Base = {
    orderCode: "ORD-2026-0058",
    customerName: "شركة مدار البناء للمقاولات",
    distributorName: "البيع المباشر — الرياض",
    salesRepName: "عمر الغامدي",
    plannedDeliveryAt: hoursAhead(nowMs, 72),
    specVersion: "SPEC-ORD58-V1",
    source: "SEEDED" as const,
  };

  // DR-000571: Scenario 1 — CUTTING active 20m vs 12m ref (+8m overrun, 66.7%), NOT stale
  pushDoor({
    ...ord58Base,
    doorCode: "DR-000571",
    lineId: "LN-01",
    modelCode: "FLAT",
    colorCode: "light_oak",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    openingDirectionCode: "right_push",
    openingDirectionAr: "يمين دفع",
    roomLocationAr: "مبنى ب — مكتب 201",
    importantNoteAr: "تجاوز تشغيلي نشط في محطة القص (+8 د عن المدة المرجعية 12 د).",
    priority: "high",
    locationKind: "station",
    locationStation: "CUTTING",
    enteredLocationAt: minAgo(nowMs, 23),
    lastProgressAt: minAgo(nowMs, 20),
    lastScanAt: minAgo(nowMs, 20),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000571",
      stationCode: "CUTTING",
      elapsedActiveMin: 20,
      expectedMin: 12,
      enteredMinAgo: 23,
      nowMs,
      operators: ["أحمد الحربي"],
    }),
    activeStop: null,
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000571",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 14, endedMinsAgo: 62, actor: "م. فهد العنزي" },
        ],
      }),
      {
        eventId: "EVT-DR-000571-CUT-START",
        doorCode: "DR-000571",
        type: "OPERATION_STARTED",
        typeLabelAr: "بدء العمل بالمحطة",
        stationCode: "CUTTING",
        stationLabelAr: "القص",
        actorName: "أحمد الحربي",
        timestamp: minAgo(nowMs, 20),
        startedAt: minAgo(nowMs, 20),
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: 12,
        varianceMinutes: null,
        resultAr: "قيد التنفيذ",
        notesAr: "بدء القص وفق المقاس 900×2100 مم — تجاوزت المدة المرجعية.",
      },
    ],
    qualityRecords: [],
  });

  // DR-000572: High % overrun example (PACKAGING 31m active vs 10m ref -> +21m, 210% CRITICAL!)
  pushDoor({
    ...ord58Base,
    doorCode: "DR-000572",
    lineId: "LN-01",
    modelCode: "LINE-H",
    colorCode: "natural_teak",
    widthMm: 1000,
    heightMm: 2200,
    wallThicknessMm: 180,
    openingDirectionCode: "left_push",
    openingDirectionAr: "يسار دفع",
    roomLocationAr: "قاعة الاجتماعات الرئيسية",
    importantNoteAr: "تجاوز حرج في زمن التغليف (210% من المرجعي) مع أولوية عاجلة.",
    priority: "urgent",
    locationKind: "station",
    locationStation: "PACKAGING",
    enteredLocationAt: minAgo(nowMs, 35),
    lastProgressAt: minAgo(nowMs, 31),
    lastScanAt: minAgo(nowMs, 31),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000572",
      stationCode: "PACKAGING",
      elapsedActiveMin: 31,
      expectedMin: 10,
      enteredMinAgo: 35,
      nowMs,
      operators: ["فني طارق الشمري"],
    }),
    activeStop: null,
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000572",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 14, endedMinsAgo: 150, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 12, endedMinsAgo: 120, actor: "أ. سالم الدوسري" },
          { code: "AUTO_LINE", actualMin: 19, endedMinsAgo: 88, actor: "فني ماجد القحطاني" },
          { code: "FRAMES", actualMin: 15, endedMinsAgo: 52, actor: "فني سلطان الحربي" },
        ],
      }),
      {
        eventId: "EVT-DR-000572-PKG-START",
        doorCode: "DR-000572",
        type: "OPERATION_STARTED",
        typeLabelAr: "بدء العمل بالمحطة",
        stationCode: "PACKAGING",
        stationLabelAr: "التغليف",
        actorName: "فني طارق الشمري",
        timestamp: minAgo(nowMs, 31),
        startedAt: minAgo(nowMs, 31),
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: 10,
        varianceMinutes: null,
        resultAr: "قيد التنفيذ",
        notesAr: "تغليف مزدوج لحماية حواف الساج الطبيعي.",
      },
    ],
    qualityRecords: [],
  });

  // DR-000573: Scenario 3 — STOPPED AFTER OVERRUN (FRAMES: 24m frozen active vs 15m ref -> +9m overrun, stopped 95m ago!)
  const stop573Start = minAgo(nowMs, 95);
  pushDoor({
    ...ord58Base,
    doorCode: "DR-000573",
    lineId: "LN-02",
    modelCode: "GLASS-S",
    colorCode: "charcoal_gray",
    widthMm: 950,
    heightMm: 2150,
    wallThicknessMm: 160,
    openingDirectionCode: "right_pull",
    openingDirectionAr: "يمين سحب",
    roomLocationAr: "مكتب المدير العام",
    importantNoteAr: "تجاوز المدة المرجعية بـ +9 د ثم توقف بسبب عطل مكبس البرواز — زمن التشغيل مجمد.",
    priority: "high",
    locationKind: "station",
    locationStation: "FRAMES",
    enteredLocationAt: minAgo(nowMs, 125),
    lastProgressAt: stop573Start,
    lastScanAt: minAgo(nowMs, 119),
    isStopped: true,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: {
      operationId: "OP-DR-000573-FRAMES",
      doorCode: "DR-000573",
      stationCode: "FRAMES",
      state: "STOPPED",
      enteredAt: minAgo(nowMs, 125),
      startedAt: minAgo(nowMs, 119),
      completedAt: null,
      expectedDurationMs: 15 * 60_000,
      accumulatedActiveMs: 24 * 60_000, // FROZEN AT 24 MIN (+9m overrun — NEVER increases while stopped!)
      activeStartedAt: null,
      operatorNames: ["فني سلطان الحربي"],
    },
    activeStop: {
      stopId: "STP-DR-000573-01",
      doorCode: "DR-000573",
      stationCode: "FRAMES",
      reasonCode: "MACHINE_FAULT",
      reasonAr: "عطل فني في مكبس برواز WPC — بانتظار استبدال حساس الضغط من الصيانة",
      startedAt: stop573Start,
      endedAt: null,
      recordedBy: "فني سلطان الحربي",
      resolvedBy: null,
      resolutionNoteAr: null,
      requiresManagerApproval: true,
      escalatedAt: null,
    },
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000573",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 14, endedMinsAgo: 210, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 12, endedMinsAgo: 175, actor: "أ. سالم الدوسري" },
          { code: "AUTO_LINE", actualMin: 18, endedMinsAgo: 140, actor: "فني ماجد القحطاني" },
        ],
      }),
      {
        eventId: "EVT-DR-000573-FRM-START",
        doorCode: "DR-000573",
        type: "OPERATION_STARTED",
        typeLabelAr: "بدء العمل بالمحطة",
        stationCode: "FRAMES",
        stationLabelAr: "الحلوق والبراويز",
        actorName: "فني سلطان الحربي",
        timestamp: minAgo(nowMs, 119),
        startedAt: minAgo(nowMs, 119),
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: 15,
        varianceMinutes: null,
        resultAr: "تجاوز ثم توقف",
        notesAr: "تراكم تشغيل فعلي 24 دقيقة قبل تسجيل التوقف.",
      },
      {
        eventId: "EVT-DR-000573-STOP",
        doorCode: "DR-000573",
        type: "OPERATION_STOPPED",
        typeLabelAr: "تسجيل توقف تشغيلي",
        stationCode: "FRAMES",
        stationLabelAr: "الحلوق والبراويز",
        actorName: "فني سلطان الحربي",
        timestamp: stop573Start,
        startedAt: stop573Start,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "متوقف",
        notesAr: "عطل مكبس برواز WPC — تم تجميد زمن التشغيل الفعلي عند 24 دقيقة.",
      },
    ],
    qualityRecords: [],
  });

  // DR-000574: Scenario 4 + Section 8 + Section 35 — STALE INSIDE STATION (6h 20m since scan -> +2h 20m past 4h; NOT overrun; revision hold!)
  const stop574Start = minAgo(nowMs, 350);
  pushDoor({
    ...ord58Base,
    doorCode: "DR-000574",
    lineId: "LN-02",
    modelCode: "FLAT",
    colorCode: "snow_white",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    openingDirectionCode: "left_pull",
    openingDirectionAr: "يسار سحب",
    roomLocationAr: "الجناح الشرقي 104",
    importantNoteAr: "متوقف لمراجعة هندسية ECM (تعديل درجة اللون) — آخر مسح قبل 6 ساعات و20 دقيقة.",
    priority: "normal",
    locationKind: "station",
    locationStation: "CLADDING",
    enteredLocationAt: minAgo(nowMs, 385),
    lastProgressAt: stop574Start,
    lastScanAt: minAgo(nowMs, 380), // 6h 20m ago!
    isStopped: true,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: {
      operationId: "OP-DR-000574-CLADDING",
      doorCode: "DR-000574",
      stationCode: "CLADDING",
      state: "STOPPED",
      enteredAt: minAgo(nowMs, 385),
      startedAt: minAgo(nowMs, 360),
      completedAt: null,
      expectedDurationMs: 14 * 60_000,
      accumulatedActiveMs: 10 * 60_000, // 10m < 14m -> NOT overrun!
      activeStartedAt: null,
      operatorNames: ["م. فهد العنزي"],
    },
    activeStop: {
      stopId: "STP-DR-000574-01",
      doorCode: "DR-000574",
      stationCode: "CLADDING",
      reasonCode: "SPEC_REVISION",
      reasonAr: "مراجعة هندسية مفتوحة (ECM-R03) — بانتظار اعتماد تعديل لون القشرة من شاشة المراجعات 08",
      startedAt: stop574Start,
      endedAt: null,
      recordedBy: "م. فهد العنزي",
      resolvedBy: null,
      resolutionNoteAr: null,
      requiresManagerApproval: true,
      escalatedAt: null,
    },
    activeRework: null,
    events: [
      {
        eventId: "EVT-DR-000574-CLAD-START",
        doorCode: "DR-000574",
        type: "OPERATION_STARTED",
        typeLabelAr: "بدء العمل بالمحطة",
        stationCode: "CLADDING",
        stationLabelAr: "التلبيس",
        actorName: "م. فهد العنزي",
        timestamp: minAgo(nowMs, 360),
        startedAt: minAgo(nowMs, 360),
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: 14,
        varianceMinutes: null,
        resultAr: "بدأت ثم توقفت",
        notesAr: "توقف عند الدقيقة 10 بسبب إشعار مراجعة هندسية ECM-R03.",
      },
      {
        eventId: "EVT-DR-000574-STOP",
        doorCode: "DR-000574",
        type: "OPERATION_STOPPED",
        typeLabelAr: "توقف بسبب مراجعة مواصفات (ECM)",
        stationCode: "CLADDING",
        stationLabelAr: "التلبيس",
        actorName: "م. فهد العنزي",
        timestamp: stop574Start,
        startedAt: stop574Start,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "متوقف لمراجعة هندسية",
        notesAr: "لا يُستأنف قبل اعتماد شاشة المراجعات 08.",
      },
    ],
    qualityRecords: [],
  });

  const ord59Base = {
    orderCode: "ORD-2026-0059",
    customerName: "مجمع سما الطبي",
    distributorName: "معرض الأبواب الحديثة — جدة",
    salesRepName: "خالد العتيبي",
    plannedDeliveryAt: hoursAhead(nowMs, 56),
    specVersion: "SPEC-ORD59-V1",
    source: "SEEDED" as const,
  };

  // DR-000575: Scenario 5 — STALE BETWEEN STATIONS (interstation_queue FRAMES, last scan 5h 15m ago -> Stale ONLY, NOT overrun!)
  pushDoor({
    ...ord59Base,
    doorCode: "DR-000575",
    lineId: "LN-01",
    modelCode: "LINE-H",
    colorCode: "snow_white",
    widthMm: 1000,
    heightMm: 2200,
    wallThicknessMm: 180,
    openingDirectionCode: "right_push",
    openingDirectionAr: "يمين دفع",
    roomLocationAr: "عيادة الباطنية 3",
    importantNoteAr: "في طابور الحلوق منذ أكثر من 5 ساعات دون مسح جديد.",
    priority: "normal",
    locationKind: "interstation_queue",
    locationStation: "FRAMES",
    enteredLocationAt: minAgo(nowMs, 315),
    lastProgressAt: minAgo(nowMs, 315),
    lastScanAt: minAgo(nowMs, 315),
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: null,
    activeStop: null,
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000575",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 14, endedMinsAgo: 410, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 12, endedMinsAgo: 365, actor: "أ. سالم الدوسري" },
          { code: "AUTO_LINE", actualMin: 18, endedMinsAgo: 316, actor: "فني ماجد القحطاني" },
        ],
      }),
      {
        eventId: "EVT-DR-000575-Q-FRM",
        doorCode: "DR-000575",
        type: "QUEUED_FOR_NEXT",
        typeLabelAr: "انتقال إلى طابور الحلوق والبراويز",
        stationCode: "FRAMES",
        stationLabelAr: "بانتظار الحلوق",
        actorName: "فني ماجد القحطاني",
        timestamp: minAgo(nowMs, 315),
        startedAt: null,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "في طابور الانتظار",
        notesAr: "انتقل لطابور الحلوق ولم يُمسح منذ 5 ساعات و15 دقيقة.",
      },
    ],
    qualityRecords: [],
  });

  // DR-000576: Scenario 6 — STALE WAITING FOR QUALITY CHECK (entered QC queue 105m ago so AFTER DR-000531 FIFO #1, but lastScanAt = 5h 25m ago -> Stale, NOT Ready, NOT Overrun!)
  pushDoor({
    ...ord59Base,
    doorCode: "DR-000576",
    lineId: "LN-01",
    modelCode: "FLAT",
    colorCode: "snow_white",
    widthMm: 950,
    heightMm: 2150,
    wallThicknessMm: 160,
    openingDirectionCode: "left_push",
    openingDirectionAr: "يسار دفع",
    roomLocationAr: "المختبر المركزي",
    importantNoteAr: "أكمل التغليف وينتظر فحص الجودة — لم يُسجل له مسح منذ 5 ساعات و25 دقيقة.",
    priority: "normal",
    locationKind: "quality_queue",
    locationStation: null,
    enteredLocationAt: minAgo(nowMs, 105), // Stays AFTER DR-000531 (124m) in Screen 12 FIFO!
    lastProgressAt: minAgo(nowMs, 105),
    lastScanAt: minAgo(nowMs, 325), // Distinct lastScanAt (5h 25m ago) vs lastProgressAt (1h 45m ago)!
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: null,
    activeStop: null,
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000576",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 14, endedMinsAgo: 460, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 12, endedMinsAgo: 415, actor: "أ. سالم الدوسري" },
          { code: "AUTO_LINE", actualMin: 18, endedMinsAgo: 375, actor: "فني ماجد القحطاني" },
          { code: "FRAMES", actualMin: 15, endedMinsAgo: 340, actor: "فني سلطان الحربي" },
          { code: "PACKAGING", actualMin: 10, endedMinsAgo: 108, actor: "فني طارق الشمري" },
        ],
      }),
      {
        eventId: "EVT-DR-000576-QC-WAIT",
        doorCode: "DR-000576",
        type: "QUALITY_QUEUED",
        typeLabelAr: "دخول طابور فحص الجودة النهائي",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "بانتظار فحص الجودة",
        actorName: "فني طارق الشمري",
        timestamp: minAgo(nowMs, 105),
        startedAt: null,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "بانتظار فحص الجودة",
        notesAr: "أكمل التغليف وينتظر بوابة الجودة (آخر مسح فعلي للملصق كان قبل 5 س 25 د).",
      },
    ],
    qualityRecords: [],
  });

  // DR-000577: Scenario 7 — BOTH OVERRUN AND STALE! (AUTO_LINE 32m/18m -> +14m overrun AND lastScanAt 5h 10m ago -> Stale +1h 10m!)
  pushDoor({
    ...ord59Base,
    doorCode: "DR-000577",
    lineId: "LN-02",
    modelCode: "GLASS-S",
    colorCode: "light_oak",
    widthMm: 1000,
    heightMm: 2200,
    wallThicknessMm: 180,
    openingDirectionCode: "right_pull",
    openingDirectionAr: "يمين سحب",
    roomLocationAr: "قسم الأشعة — المدخل الرئيسي",
    importantNoteAr: "تجاوز تشغيلي نشط (+14 د) + غياب مسح منذ 5 س 10 د (يظهر في التبويبين ويُحسب مرة واحدة).",
    priority: "urgent",
    locationKind: "station",
    locationStation: "AUTO_LINE",
    enteredLocationAt: minAgo(nowMs, 38),
    lastProgressAt: minAgo(nowMs, 32),
    lastScanAt: minAgo(nowMs, 310), // 5h 10m ago -> ALSO STALE!
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: makeRunningOp({
      doorCode: "DR-000577",
      stationCode: "AUTO_LINE",
      elapsedActiveMin: 32,
      expectedMin: 18,
      enteredMinAgo: 38,
      nowMs,
      operators: ["فني ماجد القحطاني"],
    }),
    activeStop: null,
    activeRework: null,
    events: [
      ...makeCompletedStationEvents({
        doorCode: "DR-000577",
        nowMs,
        stations: [
          { code: "CLADDING", actualMin: 15, endedMinsAgo: 370, actor: "م. فهد العنزي" },
          { code: "CUTTING", actualMin: 12, endedMinsAgo: 320, actor: "أ. سالم الدوسري" },
        ],
      }),
      {
        eventId: "EVT-DR-000577-AUTO-START",
        doorCode: "DR-000577",
        type: "OPERATION_STARTED",
        typeLabelAr: "بدء العمل بالمحطة",
        stationCode: "AUTO_LINE",
        stationLabelAr: "الخط الآلي",
        actorName: "فني ماجد القحطاني",
        timestamp: minAgo(nowMs, 32),
        startedAt: minAgo(nowMs, 32),
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: 18,
        varianceMinutes: null,
        resultAr: "قيد التنفيذ",
        notesAr: "عملية تفريغ فتحة زجاج معقدة على الخط الآلي (دون إعادة مسح ملصق).",
      },
    ],
    qualityRecords: [],
  });

  // DR-000578: Section 9 — NO PRIOR SCAN FALLBACK (lastScanAt: null, enteredLocationAt 4h 50m ago -> declared fallback!)
  pushDoor({
    ...ord59Base,
    doorCode: "DR-000578",
    lineId: "LN-02",
    modelCode: "FLAT",
    colorCode: "dark_walnut",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    openingDirectionCode: "left_pull",
    openingDirectionAr: "يسار سحب",
    roomLocationAr: "ممر الطوارئ 2",
    importantNoteAr: "لم يُسجل لهذا الباب حدث مسح سابق — يُحسب الركود من وقت دخوله الموقع الحالي.",
    priority: "normal",
    locationKind: "interstation_queue",
    locationStation: "PACKAGING",
    enteredLocationAt: minAgo(nowMs, 290), // 4h 50m ago!
    lastProgressAt: minAgo(nowMs, 290),
    lastScanAt: null, // INTENTIONALLY NULL -> triggers declared fallback!
    isStopped: false,
    isRework: false,
    qualityStatus: "PENDING",
    delivered: false,
    currentOperation: null,
    activeStop: null,
    activeRework: null,
    events: makeCompletedStationEvents({
      doorCode: "DR-000578",
      nowMs,
      stations: [
        { code: "CLADDING", actualMin: 14, endedMinsAgo: 440, actor: "م. فهد العنزي" },
        { code: "CUTTING", actualMin: 12, endedMinsAgo: 390, actor: "أ. سالم الدوسري" },
        { code: "AUTO_LINE", actualMin: 18, endedMinsAgo: 345, actor: "فني ماجد القحطاني" },
        { code: "FRAMES", actualMin: 15, endedMinsAgo: 295, actor: "فني سلطان الحربي" },
      ],
    }),
    qualityRecords: [],
  });

  return doors;
}

export async function seedProductionBoardData(
  prisma: PrismaClient,
  forceReset = false
): Promise<void> {
  if (forceReset) {
    // Only reset SEEDED / IMPORTED demo rows so live released user Work Order doors remain safe!
    await prisma.productionBoardDoor.deleteMany({
      where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
    });
  }

  await prisma.productionBoardConfig.upsert({
    where: { id: "singleton" },
    update: forceReset
      ? {
          staleThresholdHours: DEFAULT_PRODUCTION_BOARD_CONFIG.staleThresholdHours,
          referenceDurationsJson:
            DEFAULT_PRODUCTION_BOARD_CONFIG.stations as unknown as Prisma.InputJsonValue,
          stationCapacitiesJson:
            DEFAULT_PRODUCTION_BOARD_CONFIG.stations as unknown as Prisma.InputJsonValue,
        }
      : {},
    create: {
      id: "singleton",
      staleThresholdHours: DEFAULT_PRODUCTION_BOARD_CONFIG.staleThresholdHours,
      referenceDurationsJson:
        DEFAULT_PRODUCTION_BOARD_CONFIG.stations as unknown as Prisma.InputJsonValue,
      stationCapacitiesJson:
        DEFAULT_PRODUCTION_BOARD_CONFIG.stations as unknown as Prisma.InputJsonValue,
    },
  });

  const seededDoors = buildSeededProductionBoardDoors(new Date());
  for (const d of seededDoors) {
    const locationKind: ProductionLocationKind = d.locationKind;
    await prisma.productionBoardDoor.upsert({
      where: { doorCode: d.doorCode },
      update: forceReset
        ? {
            orderCode: d.orderCode,
            lineId: d.lineId,
            customerName: d.customerName,
            distributorName: d.distributorName,
            salesRepName: d.salesRepName,
            plannedDeliveryAt: d.plannedDeliveryAt ? new Date(d.plannedDeliveryAt) : null,
            modelCode: d.modelCode,
            colorCode: d.colorCode,
            colorNameAr: d.colorNameAr,
            widthMm: d.widthMm,
            heightMm: d.heightMm,
            wallThicknessMm: d.wallThicknessMm,
            openingDirectionCode: d.openingDirectionCode ?? "right_push",
            openingDirectionAr: d.openingDirectionAr ?? "يمين دفع",
            frameSpecAr: d.frameSpecAr ?? null,
            lockSpecAr: d.lockSpecAr ?? null,
            roomLocationAr: d.roomLocationAr ?? null,
            importantNoteAr: d.importantNoteAr ?? null,
            priority: d.priority ?? "normal",
            specVersion: d.specVersion,
            locationKind,
            locationStation: d.locationStation,
            enteredLocationAt: new Date(d.enteredLocationAt),
            lastProgressAt: new Date(d.lastProgressAt),
            lastScanAt:
              d.lastScanAt !== undefined
                ? d.lastScanAt
                  ? new Date(d.lastScanAt)
                  : null
                : new Date(d.lastProgressAt),
            isStopped: d.isStopped,
            isRework: d.isRework,
            qualityStatus: d.qualityStatus,
            delivered: d.delivered,
            currentOperationJson: d.currentOperation
              ? (d.currentOperation as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            activeStopJson: d.activeStop
              ? (d.activeStop as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            activeReworkJson: d.activeRework
              ? (d.activeRework as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            eventsJson: d.events as unknown as Prisma.InputJsonValue,
            qualityRecordsJson: d.qualityRecords as unknown as Prisma.InputJsonValue,
            source: "SEEDED",
          }
        : {},
      create: {
        doorCode: d.doorCode,
        orderCode: d.orderCode,
        lineId: d.lineId,
        customerName: d.customerName,
        distributorName: d.distributorName,
        salesRepName: d.salesRepName,
        plannedDeliveryAt: d.plannedDeliveryAt ? new Date(d.plannedDeliveryAt) : null,
        modelCode: d.modelCode,
        colorCode: d.colorCode,
        colorNameAr: d.colorNameAr,
        widthMm: d.widthMm,
        heightMm: d.heightMm,
        wallThicknessMm: d.wallThicknessMm,
        openingDirectionCode: d.openingDirectionCode ?? "right_push",
        openingDirectionAr: d.openingDirectionAr ?? "يمين دفع",
        frameSpecAr: d.frameSpecAr ?? null,
        lockSpecAr: d.lockSpecAr ?? null,
        roomLocationAr: d.roomLocationAr ?? null,
        importantNoteAr: d.importantNoteAr ?? null,
        priority: d.priority ?? "normal",
        specVersion: d.specVersion,
        locationKind,
        locationStation: d.locationStation,
        enteredLocationAt: new Date(d.enteredLocationAt),
        lastProgressAt: new Date(d.lastProgressAt),
        lastScanAt:
          d.lastScanAt !== undefined
            ? d.lastScanAt
              ? new Date(d.lastScanAt)
              : null
            : new Date(d.lastProgressAt),
        isStopped: d.isStopped,
        isRework: d.isRework,
        qualityStatus: d.qualityStatus,
        delivered: d.delivered,
        currentOperationJson: d.currentOperation
          ? (d.currentOperation as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        activeStopJson: d.activeStop
          ? (d.activeStop as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        activeReworkJson: d.activeRework
          ? (d.activeRework as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        eventsJson: d.events as unknown as Prisma.InputJsonValue,
        qualityRecordsJson: d.qualityRecords as unknown as Prisma.InputJsonValue,
        source: "SEEDED",
      },
    });
  }
}

export { PRODUCTION_STATIONS_ORDER };
