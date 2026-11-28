import QRCode from "qrcode";
import type { Prisma } from "@prisma/client";
import { SEEDED_APPROVAL_MATERIALS } from "../../../prisma/seed-approval";
import type { ApprovalLineItem, ApprovalMaterialStockDto } from "@/domain/approval/types";
import { CPQ_COLORS } from "@/domain/cpq/config";
import type { DoorConfiguration } from "@/domain/cpq/types";
import {
  DOCUMENT_ROLE_META,
  SINDEAN_FACTORY_IDENTITY,
} from "@/domain/documents/config";
import {
  applyLedgerFinancialsToDocumentOrder,
  buildDoorQrPayload,
  buildOrderQrPayload,
  computeAccountStatementFinancials,
  type DocumentLedgerFinancials,
  computeDocumentMaterialBom,
  evaluateDeliveryPermitEligibility,
  parseImportedOrderJson,
} from "@/domain/documents/engine";
import {
  DOCUMENTS_SCHEMA_VERSION,
  type DocumentApprovedSnapshot,
  type DocumentDoorUnit,
  type DocumentLineItem,
  type DocumentOrderDto,
  type DocumentOrderOption,
  type DocumentPaymentEntry,
  type DocumentPrintLogDto,
  type DocumentRoleKey,
  type DocumentTabKey,
  type DocumentWorkspaceResponse,
  type LabelPrintMode,
} from "@/domain/documents/types";
import type {
  Order360DoorUnit,
  Order360LineItem,
  Order360Payment,
} from "@/domain/order-detail/types";
import type { RevisionDoorUnit } from "@/domain/revisions/types";
import { seedOrderDetailData } from "../../../prisma/seed-order-detail";
import { PAYMENT_METHOD_META } from "@/domain/payments/config";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { loadFinanceLedgerByOrder } from "./finance-ledger-reader";
import { prisma } from "./prisma";

const qrSvgCache = new Map<string, string>();

/**
 * P0-3: Single source of truth for money on every document. Loads Screen 15's
 * `FinancePaymentRecord` ledger (with allocations & documented adjustments) and
 * returns per-order authoritative figures keyed by orderCode.
 */
async function loadDocumentLedgerByOrder(): Promise<Map<string, DocumentLedgerFinancials>> {
  const ledger = await loadFinanceLedgerByOrder();
  const byOrder = new Map<string, DocumentLedgerFinancials>();
  for (const ofin of ledger.values()) {
    const payments: DocumentPaymentEntry[] = ofin.payments
      .filter(
        (p) =>
          p.verificationStatus === "CONFIRMED" ||
          p.verificationStatus === "PENDING_CONFIRMATION"
      )
      .map((p) => ({
        paymentRef: p.paymentId,
        amountHalala: p.amountMinor,
        methodLabelAr: PAYMENT_METHOD_META[p.method]?.labelAr ?? p.method,
        recordedAt: p.recordedAt,
        status: p.verificationStatus === "CONFIRMED" ? "CONFIRMED" : "PENDING_VERIFICATION",
        confirmedAt: p.confirmedAt,
        confirmedBy: p.confirmedBy,
        notesAr:
          p.verificationStatus === "CONFIRMED"
            ? (p.notesAr ?? "")
            : "دفعة بانتظار تأكيد الإدارة المالية — لا تُخصم من الرصيد قبل التأكيد.",
      }));

    byOrder.set(ofin.order.orderCode, {
      approvedTotalHalala: ofin.approvedTotalMinor,
      netConfirmedPaidHalala: ofin.netConfirmedPaidMinor,
      pendingPaymentsHalala: ofin.pendingPaymentsMinor,
      unpaidBalanceHalala: ofin.unpaidBalanceMinor,
      payments,
    });
  }
  return byOrder;
}

/**
 * Generates a REAL, ISO/IEC 18004 scannable QR Code SVG with Quiet Zone (margin: 2)
 * and pure monochrome black-on-white contrast (#000000 on #FFFFFF).
 */
export async function generateScannableQrSvg(payload: string): Promise<string> {
  const cached = qrSvgCache.get(payload);
  if (cached) return cached;

  const rawSvg = await QRCode.toString(payload, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#000000",
      light: "#FFFFFF",
    },
  });

  // Make SVG cleanly responsive inside physical mm containers while keeping crisp edges
  const enhancedSvg = rawSvg.replace(
    "<svg ",
    '<svg width="100%" height="100%" role="img" aria-label="QR ' +
      payload.replace(/"/g, "") +
      '" '
  );

  if (qrSvgCache.size > 400) {
    qrSvgCache.clear();
  }
  qrSvgCache.set(payload, enhancedSvg);
  return enhancedSvg;
}

async function attachQrSvgsToOrder(order: DocumentOrderDto): Promise<DocumentOrderDto> {
  const orderQrSvg = await generateScannableQrSvg(order.orderQrPayload);

  const snapshots = await Promise.all(
    order.snapshots.map(async (snap) => {
      const doors = await Promise.all(
        snap.doors.map(async (door) => ({
          ...door,
          qrSvg: door.qrSvg ?? (await generateScannableQrSvg(door.qrPayload)),
        }))
      );
      return { ...snap, doors };
    })
  );

  return {
    ...order,
    orderQrSvg,
    snapshots,
  };
}

function mapOrder360DoorStatus(
  status: Order360DoorUnit["status"]
): DocumentDoorUnit["status"] {
  if (status === "READY") return "READY";
  if (status === "IN_STATION") return "IN_STATION";
  if (status === "ON_HOLD") return "ON_HOLD";
  if (status === "REWORK") return "REWORK";
  return "WAITING_PRODUCTION";
}

function buildDoorsForLineSet(
  lines: DocumentLineItem[],
  baseDoors: Array<{
    doorId: string;
    lineId: string;
    status: DocumentDoorUnit["status"];
    qualityState: DocumentDoorUnit["qualityState"];
    holdReasonAr: string | null;
  }>,
  specVersion: string
): DocumentDoorUnit[] {
  const lineById = new Map(lines.map((l) => [l.lineId, l]));
  return baseDoors.map((d) => {
    const line = lineById.get(d.lineId) ?? lines[0]!;
    const cfg = line.configuration;
    return {
      doorId: d.doorId,
      lineId: d.lineId,
      modelCode: cfg.model,
      colorCode: cfg.color,
      colorNameAr: CPQ_COLORS[cfg.color].nameAr,
      widthMm: cfg.openingWidthMm,
      heightMm: cfg.openingHeightMm,
      wallThicknessMm: cfg.wallThicknessMm,
      hingeSide: cfg.hingeSide,
      swingDirection: cfg.swingDirection,
      frameOption: cfg.frameOption,
      architraveOption: cfg.architraveOption,
      lockType: cfg.lockType,
      locationNote: line.locationNote,
      specVersion,
      status: d.status,
      qualityState: d.qualityState,
      holdReasonAr: d.holdReasonAr,
      qrPayload: buildDoorQrPayload(d.doorId),
      qrSvg: null,
    };
  });
}

async function buildOrd42FromLiveDb(now: Date): Promise<DocumentOrderDto> {
  let rec = await prisma.orderDetailRecord.findUnique({
    where: { orderCode: "ORD-2026-0042" },
  });
  if (!rec) {
    if (!isAutoSeedDisabled()) {
      await seedOrderDetailData(prisma);
    }
    rec = await prisma.orderDetailRecord.findUnique({
      where: { orderCode: "ORD-2026-0042" },
    });
  }

  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

  const rawLines = (rec?.linesJson as unknown as Order360LineItem[] | null) ?? [];
  const rawDoors = (rec?.doorUnitsJson as unknown as Order360DoorUnit[] | null) ?? [];
  const rawPayments = (rec?.paymentsJson as unknown as Order360Payment[] | null) ?? [];
  const customerRaw = (rec?.customerJson as Record<string, string> | null) ?? {
    name: "مؤسسة الريان للمقاولات",
    mobile: "0554821930",
    city: "الرياض",
    address: "حي الملقا — طريق أنس بن مالك",
  };

  const linesV2: DocumentLineItem[] =
    rawLines.length > 0
      ? rawLines.map((l) => ({
          lineId: l.lineId,
          quantity: l.quantity,
          locationNote: l.locationNote,
          notes: l.notes,
          unitTotalHalala: l.unitTotalHalala,
          lineTotalHalala: l.lineTotalHalala,
          doorIds: rawDoors.filter((d) => d.lineId === l.lineId).map((d) => d.doorCode),
          configuration: l.configuration,
        }))
      : [
          {
            lineId: "LN-01",
            quantity: 5,
            locationNote: "غرف النوم الرئيسية — الدور الأول (فيلا 1 إلى 5)",
            notes: "مفصلات مخفية متوافقة مع حلق WPC بعرض جدار 150 مم",
            unitTotalHalala: 175000,
            lineTotalHalala: 875000,
            doorIds: ["DR-000481", "DR-000482", "DR-000483", "DR-000484", "DR-000485"],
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
            locationNote: "المجالس والصالات الداخلية — الدور الأرضي",
            notes: "تم تعديل العرض من 950 مم إلى 1000 مم وفق المراجعة المعتمدة R02",
            unitTotalHalala: 191000,
            lineTotalHalala: 764000,
            doorIds: ["DR-000486", "DR-000487", "DR-000488", "DR-000489"],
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
            locationNote: "مداخل المطابخ والممرات الخدمية",
            notes: "زجاج مصنفر أمان 6 مم + ترقية القفل إلى خدمة شاقة وفق R02",
            unitTotalHalala: 208000,
            lineTotalHalala: 624000,
            doorIds: ["DR-000490", "DR-000491", "DR-000492"],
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

  const baseDoorsMeta =
    rawDoors.length === 12
      ? rawDoors.map((d) => ({
          doorId: d.doorCode,
          lineId: d.lineId,
          status: mapOrder360DoorStatus(d.status),
          qualityState: d.qualityState,
          holdReasonAr: d.holdReasonAr ?? d.reworkReasonAr ?? null,
        }))
      : Array.from({ length: 12 }, (_, idx) => {
          const num = 481 + idx;
          const doorId = `DR-000${num}`;
          const lineId = idx < 5 ? "LN-01" : idx < 9 ? "LN-02" : "LN-03";
          const status: DocumentDoorUnit["status"] =
            idx < 7
              ? "READY"
              : idx < 9
                ? "IN_STATION"
                : idx === 9
                  ? "WAITING_PRODUCTION"
                  : idx === 10
                    ? "ON_HOLD"
                    : "REWORK";
          return {
            doorId,
            lineId,
            status,
            qualityState: idx < 7 ? ("PASSED" as const) : idx === 11 ? ("REWORK" as const) : ("PENDING" as const),
            holdReasonAr:
              idx === 10
                ? "توقف تشغيلي بانتظار توريد براويز WPC أبيض ثلجي"
                : idx === 11
                  ? "إعادة عمل قشرة PVC في محطة التلبيس"
                  : null,
          };
        });

  // Historical R01 snapshot (before R02 width & lock upgrades)
  const linesV1: DocumentLineItem[] = linesV2.map((l) => {
    if (l.lineId === "LN-02") {
      return {
        ...l,
        unitTotalHalala: 187000,
        lineTotalHalala: 187000 * l.quantity,
        notes: "النسخة التاريخية R01 (عرض 950 مم قبل توسعة R02)",
        configuration: { ...l.configuration, openingWidthMm: 950 },
      };
    }
    if (l.lineId === "LN-03") {
      return {
        ...l,
        unitTotalHalala: 200000,
        lineTotalHalala: 200000 * l.quantity,
        notes: "النسخة التاريخية R01 (قفل قياسي قبل ترقية R02)",
        configuration: { ...l.configuration, lockType: "standard" },
      };
    }
    return l;
  });

  // Historical R00 original baseline snapshot (Section 6 + Scenario 7)
  const linesV0: DocumentLineItem[] = linesV1.map((l) => {
    if (l.lineId === "LN-02") {
      return {
        ...l,
        unitTotalHalala: 183000,
        lineTotalHalala: 183000 * l.quantity,
        notes: "خط الأساس الأصلي R00 قبل جميع المراجعات الهندسية (ارتفاع 2100 مم / عرض 950 مم)",
        configuration: {
          ...l.configuration,
          openingWidthMm: 950,
          openingHeightMm: 2100,
        },
      };
    }
    return {
      ...l,
      notes: "خط الأساس الأصلي R00 عند اعتماد الطلب لأول مرة.",
    };
  });

  // 12-door ORD-2026-0042 material stocks: reflects the real snow-white architrave shortage (8 pcs short of 65 needed -> 57 available)
  const ord42Stocks: ApprovalMaterialStockDto[] = SEEDED_APPROVAL_MATERIALS.map((m) =>
    m.materialCode === "MAT-ARCH-WPC"
      ? {
          ...m,
          nameAr: "براويز WPC قياسية وأبيض ثلجي (5 قطع لكل باب)",
          physicalStock: 117,
          reservedOtherOrders: 60, // Available = 57 vs 65 required -> 8 pcs shortage matching Screen 06!
        }
      : m
  );

  const miV2 = computeDocumentMaterialBom(linesV2, ord42Stocks, {
    issueCode: "MI-2026-0042-V2",
    issuedAt: daysAgo(3),
    specVersion: "SPEC-V2",
    sourceRevisionCode: "R02",
    issuedOverrides: {
      "MAT-LOCK-STD": 10,
      "MAT-HINGE-HD": 44,
      "MAT-ARCH-WPC": 52,
      "MAT-RUBBER-SEAL": 64,
    },
  });

  // Historical preserved Material Issue Orders (NEVER overwritten when viewing snapshots!)
  const miV1 = computeDocumentMaterialBom(linesV1, SEEDED_APPROVAL_MATERIALS, {
    issueCode: "MI-2026-0042-V1",
    issuedAt: daysAgo(4),
    specVersion: "SPEC-V1",
    sourceRevisionCode: "R01",
    issuedOverrides: {
      "MAT-LOCK-STD": 8,
      "MAT-HINGE-HD": 32,
      "MAT-ARCH-WPC": 40,
      "MAT-RUBBER-SEAL": 48,
    },
    isHistoricalPreserved: true,
  });

  const miV0 = computeDocumentMaterialBom(linesV0, SEEDED_APPROVAL_MATERIALS, {
    issueCode: "MI-2026-0042-R00",
    issuedAt: daysAgo(5),
    specVersion: "SPEC-V0",
    sourceRevisionCode: "R00",
    isHistoricalPreserved: true,
  });

  const doorsV2 = buildDoorsForLineSet(linesV2, baseDoorsMeta, "SPEC-V2");
  const doorsV1 = buildDoorsForLineSet(linesV1, baseDoorsMeta, "SPEC-V1");
  const doorsV0 = buildDoorsForLineSet(linesV0, baseDoorsMeta, "SPEC-V0");

  const snapshots: DocumentApprovedSnapshot[] = [
    {
      specVersion: "SPEC-V2",
      revisionCode: "R02",
      badgeLabelAr: "من اللقطة المعتمدة — SPEC-V2 / R02",
      isCurrent: true,
      isHistorical: false,
      approvedAt: daysAgo(3),
      approvedBy: "م. عبدالكريم السديري (مدير المصنع)",
      summaryAr:
        "النسخة السارية المعتمدة بعد توسعة عرض LN-02 إلى 1000 مم وترقية أقفال LN-03 إلى خدمة شاقة.",
      coveredDoorIds: doorsV2.map((d) => d.doorId),
      lines: linesV2,
      doors: doorsV2,
      materialIssue: miV2,
    },
    {
      specVersion: "SPEC-V1",
      revisionCode: "R01",
      badgeLabelAr: "نسخة معتمدة سابقة — SPEC-V1 / R01",
      isCurrent: false,
      isHistorical: true,
      approvedAt: daysAgo(4),
      approvedBy: "م. عبدالكريم السديري (مدير المصنع)",
      summaryAr:
        "نسخة تاريخية سابقة (تحديث ارتفاع LN-02 إلى 2200 مم قبل تعديل عرض الفتحة في R02).",
      coveredDoorIds: doorsV1.map((d) => d.doorId),
      lines: linesV1,
      doors: doorsV1,
      materialIssue: miV1,
    },
    {
      specVersion: "SPEC-V0",
      revisionCode: "R00",
      badgeLabelAr: "من اللقطة المعتمدة الأساسية — R00",
      isCurrent: false,
      isHistorical: true,
      approvedAt: daysAgo(5),
      approvedBy: "م. عبدالكريم السديري (مدير المصنع)",
      summaryAr:
        "خط الأساس الأصلي R00 المعتمد عند إطلاق الطلب لأول مرة قبل المراجعتين R01 وR02 (للأرشفة والمقارنة فقط).",
      coveredDoorIds: doorsV0.map((d) => d.doorId),
      lines: linesV0,
      doors: doorsV0,
      materialIssue: miV0,
    },
  ];

  const payments: DocumentPaymentEntry[] =
    rawPayments.length > 0
      ? rawPayments.map((p) => ({
          paymentRef: p.paymentRef,
          amountHalala: p.amountHalala,
          methodLabelAr: p.methodLabelAr,
          recordedAt: p.recordedAt,
          status: p.status,
          confirmedAt: p.confirmedAt,
          confirmedBy: p.confirmedBy,
          notesAr: p.notesAr ?? "",
        }))
      : [
          {
            paymentRef: "PAY-2026-0042-01",
            amountHalala: 1000000,
            methodLabelAr: "تحويل بنكي (مصرف الراجحي)",
            recordedAt: daysAgo(5),
            status: "CONFIRMED",
            confirmedAt: daysAgo(4),
            confirmedBy: "م. عبدالكريم السديري",
            notesAr: "دفعة مقدمة أولى تمت مطابقتها مع كشف الحساب البنكي للمصنع.",
          },
          {
            paymentRef: "PAY-2026-0042-02",
            amountHalala: 500000,
            methodLabelAr: "نقد مع المندوب",
            recordedAt: daysAgo(1),
            status: "PENDING_VERIFICATION",
            confirmedAt: null,
            confirmedBy: null,
            notesAr:
              "النقد مع المندوب لا يُعد مستلماً ولا يُخصم من الرصيد غير المسدد حتى تؤكد الجهة المخولة استلامه.",
          },
        ];

  const accountStatement = computeAccountStatementFinancials(linesV2, payments, {
    statementCode: "STMT-2026-0042",
    issuedAt: now.toISOString(),
    specVersion: "SPEC-V2",
    hasFinancialData: true,
  });

  const deliveryPermit = evaluateDeliveryPermitEligibility({
    doors: doorsV2,
    unpaidBalanceHalala: accountStatement.unpaidBalanceHalala,
    hasFinancialData: true,
    hasApprovedSpecs: true,
  });

  return {
    schemaVersion: DOCUMENTS_SCHEMA_VERSION,
    orderCode: "ORD-2026-0042",
    workOrderCode: "WO-2026-0042",
    sourceKind: rec ? "live_db" : "scenario_seed",
    sourceLabelAr: rec
      ? "بيانات حية من قاعدة بيانات سنديان (الشاشة 06 + 08)"
      : "بيانات العرض المرجعي للطلب ORD-2026-0042",
    isDemoData: true,
    orderStatus: "IN_PRODUCTION",
    orderStatusLabelAr: "قيد الإنتاج",
    workOrderReleased: true,
    workOrderStatusLabelAr: "مُطلق لصالة الإنتاج (ساري — الطباعة لا تبدأ أو تنهي مرحلة)",
    factoryNameAr: SINDEAN_FACTORY_IDENTITY.nameAr,
    factoryCityAr: SINDEAN_FACTORY_IDENTITY.locationAr,
    customer: {
      name: customerRaw.name ?? "مؤسسة الريان للمقاولات",
      mobile: customerRaw.mobile ?? "0554821930",
      city: customerRaw.city ?? "الرياض",
      address: customerRaw.address ?? "حي الملقا — طريق أنس بن مالك",
    },
    distributorName: rec?.distributorName ?? "معرض الأبواب الحديثة — جدة",
    salesRepName: rec?.salesRepName ?? "خالد العتيبي",
    createdAt: rec?.orderCreatedAt.toISOString() ?? daysAgo(6),
    plannedDeliveryAt: rec?.plannedDeliveryAt?.toISOString() ?? daysAhead(4),
    orderQrPayload: buildOrderQrPayload("ORD-2026-0042"),
    orderQrSvg: null,
    currentSpecVersion: "SPEC-V2",
    snapshots,
    accountStatement,
    deliveryPermit,
    completeness: {
      hasApprovedSpecs: true,
      hasDoorIds: true,
      hasMaterialData: true,
      hasFinancialData: true,
      warningsAr: [],
    },
  };
}

/**
 * Scenario 5: 20-Door Screen 07 Order (`ORD-2026-0051`)
 * Produces EXACTLY 20 door IDs (DR-000801..DR-000820) and exact BOM:
 * 20 locks, 80 hinges, 108 architraves (8% waste -> 18 shortage), 126 m rubber (5% waste).
 */
async function buildOrd51TwentyDoorScenario(now: Date): Promise<DocumentOrderDto> {
  const rec = await prisma.approvalOrderRecord.findUnique({
    where: { orderCode: "ORD-2026-0051" },
  });
  // Use the preserved approval-time baseline stocks (Section 18: historical/approved
  // Material Issue Orders MUST NOT double-count their own reservation or rewrite retroactively).
  const stocks: ApprovalMaterialStockDto[] = SEEDED_APPROVAL_MATERIALS;

  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

  const rawLines = (rec?.linesJson as unknown as ApprovalLineItem[] | null) ?? null;

  const lines: DocumentLineItem[] =
    rawLines && rawLines.length > 0
      ? (() => {
          let cursor = 801;
          return rawLines.map((l) => {
            const ids = Array.from({ length: l.quantity }, () => {
              const id = `DR-${String(cursor).padStart(6, "0")}`;
              cursor += 1;
              return id;
            });
            return {
              lineId: l.lineId,
              quantity: l.quantity,
              locationNote: l.locationNote,
              notes: l.notes,
              unitTotalHalala: l.unitTotalHalala,
              lineTotalHalala: l.lineTotalHalala,
              doorIds: ids,
              configuration: l.configuration,
            };
          });
        })()
      : [
          {
            lineId: "LN-01",
            quantity: 12,
            locationNote: "أجنحة الفلل 1–4 — غرف النوم الرئيسية",
            notes: "مثال مرجعي (20 باباً إجمالاً) لاختبار BOM وفحص نقص البراويز.",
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
            locationNote: "المجالس والصالات — الدور الأرضي",
            notes: "براويز جهتين + مفصلات ثقيلة (4 لكل باب).",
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

  const baseDoors = lines.flatMap((line) =>
    line.doorIds.map((doorId) => ({
      doorId,
      lineId: line.lineId,
      status: "WAITING_PRODUCTION" as const,
      qualityState: "PENDING" as const,
      holdReasonAr: null,
    }))
  );

  const doors = buildDoorsForLineSet(lines, baseDoors, "SPEC-V1");

  const materialIssue = computeDocumentMaterialBom(lines, stocks, {
    issueCode: "MI-2026-0051",
    issuedAt: daysAgo(1),
    specVersion: "SPEC-V1",
    sourceRevisionCode: "R00",
  });

  const payments: DocumentPaymentEntry[] = [
    {
      paymentRef: "PAY-2026-0051-01",
      amountHalala: 1260000, // 12,600.00 SAR confirmed 30% deposit
      methodLabelAr: "تحويل بنكي (البنك الأهلي السعودي)",
      recordedAt: daysAgo(2),
      status: "CONFIRMED",
      confirmedAt: daysAgo(1),
      confirmedBy: "م. عبدالكريم السديري",
      notesAr: "دفعة مقدمة مؤكدة 30% عند اعتماد الطلب.",
    },
  ];

  const accountStatement = computeAccountStatementFinancials(lines, payments, {
    statementCode: "STMT-2026-0051",
    issuedAt: now.toISOString(),
    specVersion: "SPEC-V1",
    hasFinancialData: true,
  });

  const deliveryPermit = evaluateDeliveryPermitEligibility({
    doors,
    unpaidBalanceHalala: accountStatement.unpaidBalanceHalala,
    hasFinancialData: true,
    hasApprovedSpecs: true,
    extraBlockingHolds: materialIssue.hasShortage
      ? ["نقص 18 قطعة براويز WPC (MAT-ARCH-WPC) قيد الاستكمال"]
      : [],
  });

  const customerRaw = (rec?.customerJson as Record<string, string> | null) ?? {
    name: "شركة المدار للتطوير العقاري",
    mobile: "0509123456",
    city: "الرياض",
    address: "حي النرجس — مشروع فلل المدار",
  };

  const snapshot: DocumentApprovedSnapshot = {
    specVersion: "SPEC-V1",
    revisionCode: "R00",
    badgeLabelAr: "من اللقطة المعتمدة الأساسية — R00 (سيناريو 20 باباً)",
    isCurrent: true,
    isHistorical: false,
    approvedAt: daysAgo(1),
    approvedBy: "م. عبدالكريم السديري (مدير المصنع)",
    summaryAr:
      "اعتماد الشاشة 07 (20 باباً: 12× FLAT + 8× LINE-H) مع رصد عجز 18 قطعة براويز WPC وهالك 8% براويز و5% ربر.",
    coveredDoorIds: doors.map((d) => d.doorId),
    lines,
    doors,
    materialIssue,
  };

  return {
    schemaVersion: DOCUMENTS_SCHEMA_VERSION,
    orderCode: "ORD-2026-0051",
    workOrderCode: "WO-2026-0051",
    sourceKind: rec ? "live_db" : "scenario_seed",
    sourceLabelAr: "سيناريو الاعتماد 20 باباً (الشاشة 07 — BOM والهالك)",
    isDemoData: true,
    orderStatus: "APPROVED",
    orderStatusLabelAr: "معتمد (بانتظار إطلاق الإنتاج)",
    workOrderReleased: false,
    workOrderStatusLabelAr: "أمر تشغيل مُعدّ — لم يُطلق للتنفيذ الفعلي بعد",
    factoryNameAr: SINDEAN_FACTORY_IDENTITY.nameAr,
    factoryCityAr: SINDEAN_FACTORY_IDENTITY.locationAr,
    customer: {
      name: customerRaw.name ?? "شركة المدار للتطوير العقاري",
      mobile: customerRaw.mobile ?? "0509123456",
      city: customerRaw.city ?? "الرياض",
      address: customerRaw.address ?? "حي النرجس — مشروع فلل المدار",
    },
    distributorName: rec?.distributorName ?? "معرض نخبة الأبواب — الرياض",
    salesRepName: rec?.salesRepName ?? "سعود القحطاني",
    createdAt: daysAgo(3),
    plannedDeliveryAt: daysAhead(12),
    orderQrPayload: buildOrderQrPayload("ORD-2026-0051"),
    orderQrSvg: null,
    currentSpecVersion: "SPEC-V1",
    snapshots: [snapshot],
    accountStatement,
    deliveryPermit,
    completeness: {
      hasApprovedSpecs: true,
      hasDoorIds: true,
      hasMaterialData: true,
      hasFinancialData: true,
      warningsAr: [],
    },
  };
}

/**
 * Non-default Delivery Permit Eligibility Test Scenario (`ORD-2026-0060`):
 * 6/6 doors READY, 6/6 QC PASSED, 0.00 SAR unpaid confirmed balance, 0 holds.
 * Proves Delivery Permit eligibility rules are strictly data-driven and NOT hardcoded disabled!
 */
function buildOrd60EligibleDeliveryScenario(now: Date): DocumentOrderDto {
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

  const cfg1: DoorConfiguration = {
    leafType: "single",
    openingWidthMm: 900,
    openingHeightMm: 2100,
    wallThicknessMm: 150,
    model: "FLAT",
    color: "snow_white",
    hingeSide: "right",
    swingDirection: "push",
    frameOption: "with_frame",
    architraveOption: "both_sides",
    lockType: "standard",
  };
  const cfg2: DoorConfiguration = {
    leafType: "single",
    openingWidthMm: 950,
    openingHeightMm: 2150,
    wallThicknessMm: 160,
    model: "LINE-H",
    color: "dark_walnut",
    hingeSide: "left",
    swingDirection: "pull",
    frameOption: "with_frame",
    architraveOption: "both_sides",
    lockType: "privacy",
  };

  const lines: DocumentLineItem[] = [
    {
      lineId: "LN-01",
      quantity: 4,
      locationNote: "المكاتب التنفيذية — الجناح الشرقي",
      notes: "اكتمل التصنيع والفحص النهائي والتغليف بالكامل.",
      unitTotalHalala: 175000,
      lineTotalHalala: 700000,
      doorIds: ["DR-000901", "DR-000902", "DR-000903", "DR-000904"],
      configuration: cfg1,
    },
    {
      lineId: "LN-02",
      quantity: 2,
      locationNote: "قاعة الإدارة العليا — الدور الثالث",
      notes: "مطابق للقطة SPEC-V1 واجتاز فحص الجودة المستقل.",
      unitTotalHalala: 190000,
      lineTotalHalala: 380000,
      doorIds: ["DR-000905", "DR-000906"],
      configuration: cfg2,
    },
  ];

  const baseDoors = lines.flatMap((line) =>
    line.doorIds.map((doorId) => ({
      doorId,
      lineId: line.lineId,
      status: "READY" as const,
      qualityState: "PASSED" as const,
      holdReasonAr: null,
    }))
  );

  const doors = buildDoorsForLineSet(lines, baseDoors, "SPEC-V1");

  // Subtotal = 1,080,000 halala (10,800 SAR), VAT 15% = 162,000 (1,620 SAR), Grand Total = 1,242,000 (12,420 SAR)
  const payments: DocumentPaymentEntry[] = [
    {
      paymentRef: "PAY-2026-0060-01",
      amountHalala: 621000,
      methodLabelAr: "تحويل بنكي (مصرف الراجحي)",
      recordedAt: daysAgo(10),
      status: "CONFIRMED",
      confirmedAt: daysAgo(9),
      confirmedBy: "م. عبدالكريم السديري",
      notesAr: "دفعة مقدمة 50% مؤكدة الاستلام.",
    },
    {
      paymentRef: "PAY-2026-0060-02",
      amountHalala: 621000,
      methodLabelAr: "تحويل بنكي (مصرف الراجحي)",
      recordedAt: daysAgo(1),
      status: "CONFIRMED",
      confirmedAt: daysAgo(1),
      confirmedBy: "أ. سارة العجلان",
      notesAr: "دفعة نهائية 50% مؤكدة — تم سداد كامل قيمة الطلب.",
    },
  ];

  const materialIssue = computeDocumentMaterialBom(lines, SEEDED_APPROVAL_MATERIALS, {
    issueCode: "MI-2026-0060",
    issuedAt: daysAgo(8),
    specVersion: "SPEC-V1",
    sourceRevisionCode: "R00",
    issuedOverrides: {
      "MAT-LOCK-STD": 6,
      "MAT-HINGE-HD": 24,
      "MAT-ARCH-WPC": 33,
      "MAT-RUBBER-SEAL": 37.8,
    },
  });

  const accountStatement = computeAccountStatementFinancials(lines, payments, {
    statementCode: "STMT-2026-0060",
    issuedAt: now.toISOString(),
    specVersion: "SPEC-V1",
    hasFinancialData: true,
  });

  const deliveryPermit = evaluateDeliveryPermitEligibility({
    doors,
    unpaidBalanceHalala: accountStatement.unpaidBalanceHalala,
    hasFinancialData: true,
    hasApprovedSpecs: true,
  });

  const snapshot: DocumentApprovedSnapshot = {
    specVersion: "SPEC-V1",
    revisionCode: "R00",
    badgeLabelAr: "من اللقطة المعتمدة الأساسية — R00 (جاهز ومُسدَّد بالكامل)",
    isCurrent: true,
    isHistorical: false,
    approvedAt: daysAgo(9),
    approvedBy: "م. عبدالكريم السديري (مدير المصنع)",
    summaryAr:
      "سيناريو اختبار غير افتراضي مكتمل الشروط (6/6 أبواب جاهزة + جودة مجتازة + سداد مؤكد 100%) لإثبات أهلية إذن التسليم.",
    coveredDoorIds: doors.map((d) => d.doorId),
    lines,
    doors,
    materialIssue,
  };

  return {
    schemaVersion: DOCUMENTS_SCHEMA_VERSION,
    orderCode: "ORD-2026-0060",
    workOrderCode: "WO-2026-0060",
    sourceKind: "scenario_seed",
    sourceLabelAr: "سيناريو اختبار جاهزية إذن التسليم (غير افتراضي)",
    isDemoData: true,
    orderStatus: "READY_FOR_DELIVERY",
    orderStatusLabelAr: "جاهز للتسليم (مُسدَّد 100%)",
    workOrderReleased: true,
    workOrderStatusLabelAr: "مكتمل التصنيع والفحص النهائي (6/6)",
    factoryNameAr: SINDEAN_FACTORY_IDENTITY.nameAr,
    factoryCityAr: SINDEAN_FACTORY_IDENTITY.locationAr,
    customer: {
      name: "مجموعة أفق للأعمال والتطوير",
      mobile: "0551198844",
      city: "الرياض",
      address: "حي حطين — برج أفق الإداري",
    },
    distributorName: "البيع المباشر — المصنع",
    salesRepName: "خالد العتيبي",
    createdAt: daysAgo(12),
    plannedDeliveryAt: now.toISOString(),
    orderQrPayload: buildOrderQrPayload("ORD-2026-0060"),
    orderQrSvg: null,
    currentSpecVersion: "SPEC-V1",
    snapshots: [snapshot],
    accountStatement,
    deliveryPermit,
    completeness: {
      hasApprovedSpecs: true,
      hasDoorIds: true,
      hasMaterialData: true,
      hasFinancialData: true,
      warningsAr: [],
    },
  };
}

/**
 * Server-side role projection: strips financial details for roles without financial access.
 */
function applyRoleProjection(
  order: DocumentOrderDto,
  role: DocumentRoleKey
): DocumentOrderDto {
  const perm = DOCUMENT_ROLE_META[role];
  if (perm.canViewFinancials) {
    return order;
  }

  return {
    ...order,
    accountStatement: {
      ...order.accountStatement,
      lines: [],
      subtotalHalala: 0,
      vatHalala: 0,
      grandTotalHalala: 0,
      confirmedPaidHalala: 0,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 0,
      confirmedPayments: [],
      pendingPayments: [],
      redactedForRole: true,
    },
  };
}

export function normalizeDocumentRole(raw?: string | null): DocumentRoleKey {
  if (
    raw === "factory_manager" ||
    raw === "production_manager" ||
    raw === "coordinator" ||
    raw === "warehouse_manager" ||
    raw === "finance_officer"
  ) {
    return raw;
  }
  return "factory_manager";
}

/**
 * Dynamic cross-screen hydrator: whenever Screens 06, 07, 08, or 24 deep-link
 * to `/documents?orderId=<ORDER_CODE>`, resolves that exact live order directly
 * from PostgreSQL (`OrderDetailRecord`, `ApprovalOrderRecord`, or `RevisionOrderContext`).
 * Preserves strict honesty: NEVER fabricates door IDs or approved specs if absent!
 */
async function resolveDynamicOrderFromDb(
  orderCode: string,
  now: Date
): Promise<DocumentOrderDto | null> {
  if (!orderCode) return null;

  // 1. Try OrderDetailRecord (Screen 06 / 05)
  const detailRec = await prisma.orderDetailRecord.findUnique({
    where: { orderCode },
  });
  if (detailRec) {
    const rawLines = (detailRec.linesJson as unknown as Order360LineItem[] | null) ?? [];
    const rawDoors = (detailRec.doorUnitsJson as unknown as Order360DoorUnit[] | null) ?? [];
    const rawPayments = (detailRec.paymentsJson as unknown as Order360Payment[] | null) ?? [];
    const customerRaw = (detailRec.customerJson as Record<string, string> | null) ?? {};
    const approvedSpecRaw = (detailRec.approvedSpecJson as Record<string, unknown> | null) ?? null;

    const hasApprovedSpecs =
      Boolean(approvedSpecRaw) ||
      ["APPROVED", "IN_PRODUCTION", "READY", "DELIVERED"].includes(detailRec.status);
    const specVersion =
      (approvedSpecRaw &&
        typeof approvedSpecRaw.specVersion === "string" &&
        approvedSpecRaw.specVersion) ||
      (hasApprovedSpecs ? "SPEC-V1" : "UNAPPROVED-DRAFT");

    const lines: DocumentLineItem[] = rawLines.map((l) => ({
      lineId: l.lineId,
      quantity: l.quantity,
      locationNote: l.locationNote,
      notes: l.notes,
      unitTotalHalala: l.unitTotalHalala,
      lineTotalHalala: l.lineTotalHalala,
      doorIds: rawDoors.filter((d) => d.lineId === l.lineId).map((d) => d.doorCode),
      configuration: l.configuration,
    }));

    const baseDoors = rawDoors.map((d) => ({
      doorId: d.doorCode,
      lineId: d.lineId,
      status: mapOrder360DoorStatus(d.status),
      qualityState: d.qualityState,
      holdReasonAr: d.holdReasonAr ?? d.reworkReasonAr ?? null,
    }));
    const doors = lines.length > 0 ? buildDoorsForLineSet(lines, baseDoors, specVersion) : [];
    const hasDoorIds = doors.length > 0;

    const payments: DocumentPaymentEntry[] = rawPayments.map((p) => ({
      paymentRef: p.paymentRef,
      amountHalala: p.amountHalala,
      methodLabelAr: p.methodLabelAr,
      recordedAt: p.recordedAt,
      status: p.status,
      confirmedAt: p.confirmedAt,
      confirmedBy: p.confirmedBy,
      notesAr: p.notesAr ?? "",
    }));

    const materialIssue = computeDocumentMaterialBom(
      hasApprovedSpecs ? lines : [],
      SEEDED_APPROVAL_MATERIALS,
      {
        issueCode: `MI-${orderCode.replace(/^ORD-/, "")}`,
        issuedAt: detailRec.updatedAt.toISOString(),
        specVersion,
        sourceRevisionCode: hasApprovedSpecs ? "R00" : "DRAFT",
      }
    );

    const accountStatement = computeAccountStatementFinancials(lines, payments, {
      statementCode: `STMT-${orderCode.replace(/^ORD-/, "")}`,
      issuedAt: now.toISOString(),
      specVersion,
      hasFinancialData: lines.length > 0,
    });

    const deliveryPermit = evaluateDeliveryPermitEligibility({
      doors,
      unpaidBalanceHalala: accountStatement.unpaidBalanceHalala,
      hasFinancialData: lines.length > 0,
      hasApprovedSpecs,
    });

    const warningsAr: string[] = [];
    if (!hasApprovedSpecs) {
      warningsAr.push("الطلب لم يُعتمد بعد — لا يُصدر أمر تشغيل معتمد قبل الاعتماد.");
    }
    if (!hasDoorIds) {
      warningsAr.push("لم تُولّد معرفات الأبواب الفردية لهذا الطلب بعد.");
    }

    const snapshot: DocumentApprovedSnapshot = {
      specVersion,
      revisionCode: hasApprovedSpecs ? "R00" : "DRAFT",
      badgeLabelAr: hasApprovedSpecs
        ? `من اللقطة المعتمدة — ${specVersion}`
        : "مسودة طلب قبل الاعتماد — غير معتمد للتشغيل",
      isCurrent: true,
      isHistorical: false,
      approvedAt: detailRec.updatedAt.toISOString(),
      approvedBy: hasApprovedSpecs ? "اعتماد مسجل في تفاصيل الطلب (الشاشة 06)" : "غير معتمد",
      summaryAr: `بيانات الطلب ${orderCode} من قاعدة بيانات الشاشة 06 (${lines.length} بنود / ${doors.length} أبواب).`,
      coveredDoorIds: doors.map((d) => d.doorId),
      lines,
      doors,
      materialIssue,
    };

    return {
      schemaVersion: DOCUMENTS_SCHEMA_VERSION,
      orderCode,
      workOrderCode: `WO-${orderCode.replace(/^ORD-/, "")}`,
      sourceKind: "live_db",
      sourceLabelAr: "بيانات حية من الشاشة 06 (تفاصيل الطلب)",
      isDemoData: true,
      orderStatus: detailRec.status,
      orderStatusLabelAr: detailRec.status === "IN_PRODUCTION" ? "قيد الإنتاج" : detailRec.status === "APPROVED" ? "معتمد" : detailRec.status,
      workOrderReleased: detailRec.status === "IN_PRODUCTION",
      workOrderStatusLabelAr:
        detailRec.status === "IN_PRODUCTION"
          ? "مُطلق للتشغيل"
          : hasApprovedSpecs
            ? "معتمد — بانتظار إطلاق التشغيل"
            : "غير معتمد للتشغيل بعد",
      factoryNameAr: SINDEAN_FACTORY_IDENTITY.nameAr,
      factoryCityAr: SINDEAN_FACTORY_IDENTITY.locationAr,
      customer: {
        name: customerRaw.name ?? "عميل سنديان",
        mobile: customerRaw.mobile ?? "—",
        city: customerRaw.city ?? "الرياض",
        address: customerRaw.address ?? "—",
      },
      distributorName: detailRec.distributorName ?? "—",
      salesRepName: detailRec.salesRepName ?? "—",
      createdAt: detailRec.orderCreatedAt.toISOString(),
      plannedDeliveryAt: detailRec.plannedDeliveryAt?.toISOString() ?? null,
      orderQrPayload: buildOrderQrPayload(orderCode),
      orderQrSvg: null,
      currentSpecVersion: specVersion,
      snapshots: [snapshot],
      accountStatement,
      deliveryPermit,
      completeness: {
        hasApprovedSpecs,
        hasDoorIds,
        hasMaterialData: hasApprovedSpecs && lines.length > 0,
        hasFinancialData: lines.length > 0,
        warningsAr,
      },
    };
  }

  // 2. Try RevisionOrderContext (Screen 08 — e.g. ORD-2026-0052)
  const revRec = await prisma.revisionOrderContext.findUnique({
    where: { orderCode },
  });
  if (revRec) {
    const revDoors = (revRec.doorsJson as unknown as RevisionDoorUnit[] | null) ?? [];
    const customerRaw = (revRec.customerJson as Record<string, string> | null) ?? {};
    const specVersion = revRec.activeSpecVersion || "SPEC-V1";

    // Group doors into lines by lineId
    const lineGroups = new Map<string, RevisionDoorUnit[]>();
    for (const d of revDoors) {
      const list = lineGroups.get(d.lineId) ?? [];
      list.push(d);
      lineGroups.set(d.lineId, list);
    }

    const lines: DocumentLineItem[] = Array.from(lineGroups.entries()).map(([lineId, list]) => {
      const sample = list[0]!;
      const lineTotalHalala = list.reduce((s, d) => s + d.unitPriceHalala, 0);
      return {
        lineId,
        quantity: list.length,
        locationNote: `مجموعة أبواب البند ${lineId}`,
        notes: `وفق النسخة المعتمدة ${specVersion}`,
        unitTotalHalala: sample.unitPriceHalala,
        lineTotalHalala,
        doorIds: list.map((d) => d.doorId),
        configuration: sample.configuration,
      };
    });

    const doors: DocumentDoorUnit[] = revDoors.map((d) => ({
      doorId: d.doorId,
      lineId: d.lineId,
      modelCode: d.configuration.model,
      colorCode: d.configuration.color,
      colorNameAr: CPQ_COLORS[d.configuration.color].nameAr,
      widthMm: d.configuration.openingWidthMm,
      heightMm: d.configuration.openingHeightMm,
      wallThicknessMm: d.configuration.wallThicknessMm,
      hingeSide: d.configuration.hingeSide,
      swingDirection: d.configuration.swingDirection,
      frameOption: d.configuration.frameOption,
      architraveOption: d.configuration.architraveOption,
      lockType: d.configuration.lockType,
      locationNote: `البند ${d.lineId}`,
      specVersion: d.currentSpecVersion || specVersion,
      status:
        d.status === "READY"
          ? "READY"
          : d.status === "IN_STATION"
            ? "IN_STATION"
            : d.status === "REWORK"
              ? "REWORK"
              : d.status === "ON_HOLD" || d.status === "REVISION_HOLD"
                ? "ON_HOLD"
                : "WAITING_PRODUCTION",
      qualityState: d.qualityState,
      holdReasonAr: d.revisionHoldReasonAr ?? d.preExistingHoldReasonAr ?? null,
      qrPayload: buildDoorQrPayload(d.doorId),
      qrSvg: null,
    }));

    const materialIssue = computeDocumentMaterialBom(lines, SEEDED_APPROVAL_MATERIALS, {
      issueCode: `MI-${orderCode.replace(/^ORD-/, "")}`,
      issuedAt: revRec.updatedAt.toISOString(),
      specVersion,
      sourceRevisionCode: specVersion === "SPEC-V1" ? "R00" : "R01",
    });

    const accountStatement = computeAccountStatementFinancials(lines, [], {
      statementCode: `STMT-${orderCode.replace(/^ORD-/, "")}`,
      issuedAt: now.toISOString(),
      specVersion,
      hasFinancialData: false,
    });

    const deliveryPermit = evaluateDeliveryPermitEligibility({
      doors,
      unpaidBalanceHalala: accountStatement.unpaidBalanceHalala,
      hasFinancialData: false,
      hasApprovedSpecs: true,
    });

    const snapshot: DocumentApprovedSnapshot = {
      specVersion,
      revisionCode: specVersion === "SPEC-V1" ? "R00" : "REV",
      badgeLabelAr: `من اللقطة المعتمدة الحية (الشاشة 08) — ${specVersion}`,
      isCurrent: true,
      isHistorical: false,
      approvedAt: revRec.updatedAt.toISOString(),
      approvedBy: "سجل المراجعات الهندسية (الشاشة 08)",
      summaryAr: `بيانات الطلب ${orderCode} من سياق المراجعات الهندسية (${doors.length} أبواب).`,
      coveredDoorIds: doors.map((d) => d.doorId),
      lines,
      doors,
      materialIssue,
    };

    return {
      schemaVersion: DOCUMENTS_SCHEMA_VERSION,
      orderCode,
      workOrderCode: `WO-${orderCode.replace(/^ORD-/, "")}`,
      sourceKind: "live_db",
      sourceLabelAr: "بيانات حية من الشاشة 08 (المراجعات الهندسية)",
      isDemoData: true,
      orderStatus: revRec.orderStatus,
      orderStatusLabelAr: revRec.orderStatus === "IN_PRODUCTION" ? "قيد الإنتاج" : "معتمد",
      workOrderReleased: revRec.orderStatus === "IN_PRODUCTION",
      workOrderStatusLabelAr: "مرتبط بسجل المراجعات الهندسية",
      factoryNameAr: SINDEAN_FACTORY_IDENTITY.nameAr,
      factoryCityAr: SINDEAN_FACTORY_IDENTITY.locationAr,
      customer: {
        name: customerRaw.name ?? "عميل سنديان",
        mobile: customerRaw.mobile ?? "—",
        city: customerRaw.city ?? "الرياض",
        address: customerRaw.address ?? "—",
      },
      distributorName: revRec.distributorName ?? "—",
      salesRepName: revRec.salesRepName ?? "—",
      createdAt: revRec.createdAt.toISOString(),
      plannedDeliveryAt: revRec.plannedDeliveryAt?.toISOString() ?? null,
      orderQrPayload: buildOrderQrPayload(orderCode),
      orderQrSvg: null,
      currentSpecVersion: specVersion,
      snapshots: [snapshot],
      accountStatement,
      deliveryPermit,
      completeness: {
        hasApprovedSpecs: true,
        hasDoorIds: doors.length > 0,
        hasMaterialData: lines.length > 0,
        hasFinancialData: false,
        warningsAr: ["سجل الدفعات التفصيلي غير مضمّن في سياق المراجعات الهندسية لهذا الطلب."],
      },
    };
  }

  // 3. Try ApprovalOrderRecord (Screen 07 — e.g. ORD-2026-0054 / ORD-2026-0055)
  const apprRec = await prisma.approvalOrderRecord.findUnique({
    where: { orderCode },
  });
  if (apprRec) {
    const rawLines = (apprRec.linesJson as unknown as ApprovalLineItem[] | null) ?? [];
    const rawGenDoors = (apprRec.generatedDoorsJson as unknown as Array<{
      doorId: string;
      lineId: string;
    }> | null) ?? [];
    const customerRaw = (apprRec.customerJson as Record<string, string> | null) ?? {};
    const paymentSum = (apprRec.paymentSummaryJson as Record<string, number> | null) ?? {};
    const hasApprovedSpecs = apprRec.status === "APPROVED";
    const specVersion = hasApprovedSpecs ? "SPEC-V1" : "UNAPPROVED-DRAFT";

    const lines: DocumentLineItem[] = rawLines.map((l) => ({
      lineId: l.lineId,
      quantity: l.quantity,
      locationNote: l.locationNote,
      notes: l.notes,
      unitTotalHalala: l.unitTotalHalala,
      lineTotalHalala: l.lineTotalHalala,
      doorIds: rawGenDoors.filter((d) => d.lineId === l.lineId).map((d) => d.doorId),
      configuration: l.configuration,
    }));

    const baseDoors = rawGenDoors.map((d) => ({
      doorId: d.doorId,
      lineId: d.lineId,
      status: "WAITING_PRODUCTION" as const,
      qualityState: "PENDING" as const,
      holdReasonAr: null,
    }));
    const doors = lines.length > 0 ? buildDoorsForLineSet(lines, baseDoors, specVersion) : [];
    const hasDoorIds = doors.length > 0;

    const confirmedHalala = typeof paymentSum.confirmedPaidHalala === "number" ? paymentSum.confirmedPaidHalala : 0;
    const pendingHalala = typeof paymentSum.pendingVerificationHalala === "number" ? paymentSum.pendingVerificationHalala : 0;
    const payments: DocumentPaymentEntry[] = [];
    if (confirmedHalala > 0) {
      payments.push({
        paymentRef: `PAY-${orderCode.replace(/^ORD-/, "")}-01`,
        amountHalala: confirmedHalala,
        methodLabelAr: "دفعة مقدمة مؤكدة (الشاشة 07)",
        recordedAt: apprRec.submittedAt.toISOString(),
        status: "CONFIRMED",
        confirmedAt: apprRec.updatedAt.toISOString(),
        confirmedBy: "إدارة المصنع",
        notesAr: "",
      });
    }
    if (pendingHalala > 0) {
      payments.push({
        paymentRef: `PAY-${orderCode.replace(/^ORD-/, "")}-02`,
        amountHalala: pendingHalala,
        methodLabelAr: "دفعة بانتظار التحقق",
        recordedAt: apprRec.submittedAt.toISOString(),
        status: "PENDING_VERIFICATION",
        confirmedAt: null,
        confirmedBy: null,
        notesAr: "لا تُخصم من الرصيد قبل تأكيد الاستلام.",
      });
    }

    const materialIssue = computeDocumentMaterialBom(
      hasApprovedSpecs ? lines : [],
      SEEDED_APPROVAL_MATERIALS,
      {
        issueCode: `MI-${orderCode.replace(/^ORD-/, "")}`,
        issuedAt: apprRec.updatedAt.toISOString(),
        specVersion,
        sourceRevisionCode: hasApprovedSpecs ? "R00" : "DRAFT",
      }
    );

    const accountStatement = computeAccountStatementFinancials(lines, payments, {
      statementCode: `STMT-${orderCode.replace(/^ORD-/, "")}`,
      issuedAt: now.toISOString(),
      specVersion,
      hasFinancialData: lines.length > 0,
    });

    const deliveryPermit = evaluateDeliveryPermitEligibility({
      doors,
      unpaidBalanceHalala: accountStatement.unpaidBalanceHalala,
      hasFinancialData: lines.length > 0,
      hasApprovedSpecs,
    });

    const snapshot: DocumentApprovedSnapshot = {
      specVersion,
      revisionCode: hasApprovedSpecs ? "R00" : "DRAFT",
      badgeLabelAr: hasApprovedSpecs
        ? "من اللقطة المعتمدة (الشاشة 07) — SPEC-V1 / R00"
        : "طلب بانتظار الاعتماد النهائي — غير معتمد للتشغيل",
      isCurrent: true,
      isHistorical: false,
      approvedAt: apprRec.updatedAt.toISOString(),
      approvedBy: hasApprovedSpecs ? "م. عبدالكريم السديري (مدير المصنع)" : "بانتظار الاعتماد",
      summaryAr: `بيانات الطلب ${orderCode} من شاشة المراجعة والاعتماد (${lines.length} بنود).`,
      coveredDoorIds: doors.map((d) => d.doorId),
      lines,
      doors,
      materialIssue,
    };

    return {
      schemaVersion: DOCUMENTS_SCHEMA_VERSION,
      orderCode,
      workOrderCode: `WO-${orderCode.replace(/^ORD-/, "")}`,
      sourceKind: "live_db",
      sourceLabelAr: "بيانات حية من الشاشة 07 (المراجعة والاعتماد)",
      isDemoData: true,
      orderStatus: apprRec.status,
      orderStatusLabelAr: hasApprovedSpecs ? "معتمد (الشاشة 07)" : "قيد المراجعة / بانتظار الاعتماد",
      workOrderReleased: false,
      workOrderStatusLabelAr: hasApprovedSpecs
        ? "معتمد — جاهز لتجهيز أمر التشغيل"
        : "بانتظار اعتماد مدير المصنع",
      factoryNameAr: SINDEAN_FACTORY_IDENTITY.nameAr,
      factoryCityAr: SINDEAN_FACTORY_IDENTITY.locationAr,
      customer: {
        name: customerRaw.name ?? "عميل سنديان",
        mobile: customerRaw.mobile ?? "—",
        city: customerRaw.city ?? "الرياض",
        address: customerRaw.address ?? "—",
      },
      distributorName: apprRec.distributorName ?? "—",
      salesRepName: apprRec.salesRepName ?? "—",
      createdAt: apprRec.orderCreatedAt.toISOString(),
      plannedDeliveryAt: apprRec.plannedDeliveryAt?.toISOString() ?? null,
      orderQrPayload: buildOrderQrPayload(orderCode),
      orderQrSvg: null,
      currentSpecVersion: specVersion,
      snapshots: [snapshot],
      accountStatement,
      deliveryPermit,
      completeness: {
        hasApprovedSpecs,
        hasDoorIds,
        hasMaterialData: hasApprovedSpecs && lines.length > 0,
        hasFinancialData: lines.length > 0,
        warningsAr: hasApprovedSpecs
          ? []
          : ["هذا الطلب لم يُعتمد نهائياً بعد في الشاشة 07 — لم تُولّد معرفات الأبواب."],
      },
    };
  }

  return null;
}

export async function getDocumentsWorkspace(params?: {
  orderCode?: string | null;
  role?: string | null;
}): Promise<DocumentWorkspaceResponse> {
  const activeRole = normalizeDocumentRole(params?.role);
  const now = new Date();

  const [ord42Raw, ord51Raw, importedRows, printLogsRaw, ledgerByOrder] = await Promise.all([
    buildOrd42FromLiveDb(now),
    buildOrd51TwentyDoorScenario(now),
    prisma.documentImportedOrder.findMany({ orderBy: { importedAt: "desc" }, take: 10 }),
    prisma.documentPrintLog.findMany({ orderBy: { occurredAt: "desc" }, take: 25 }),
    loadDocumentLedgerByOrder(),
  ]);

  // P0-3: every live/scenario order that exists in the Screen 15 ledger takes its money
  // figures from the ledger. Imported JSON files keep their own (flagged) figures.
  const withLedger = (order: DocumentOrderDto): DocumentOrderDto =>
    order.sourceKind === "imported_json"
      ? order
      : applyLedgerFinancialsToDocumentOrder(order, ledgerByOrder.get(order.orderCode));

  const ord42 = withLedger(ord42Raw);
  const ord51 = withLedger(ord51Raw);
  const ord60 = withLedger(buildOrd60EligibleDeliveryScenario(now));

  const importedOrders: DocumentOrderDto[] = importedRows.map(
    (row) => row.payloadJson as unknown as DocumentOrderDto
  );

  const allOrders: DocumentOrderDto[] = [ord42, ord51, ord60, ...importedOrders];
  const requestedCode = (params?.orderCode ?? "").trim().toUpperCase();
  let chosenRaw = allOrders.find((o) => o.orderCode === requestedCode);

  if (!chosenRaw && requestedCode) {
    const dynamicOrderRaw = await resolveDynamicOrderFromDb(requestedCode, now);
    if (dynamicOrderRaw) {
      const dynamicOrder = withLedger(dynamicOrderRaw);
      allOrders.push(dynamicOrder);
      chosenRaw = dynamicOrder;
    }
  }
  if (!chosenRaw) {
    chosenRaw = ord42;
  }

  const chosenWithQr = await attachQrSvgsToOrder(chosenRaw);
  const activeOrder = applyRoleProjection(chosenWithQr, activeRole);

  const availableOrders: DocumentOrderOption[] = allOrders.map((o) => {
    const currentSnap = o.snapshots.find((s) => s.isCurrent) ?? o.snapshots[0];
    const totalDoors = currentSnap?.doors.length ?? 0;
    const readyDoors = currentSnap?.doors.filter((d) => d.status === "READY").length ?? 0;
    const scenarioBadgeAr =
      o.orderCode === "ORD-2026-0042"
        ? "مرجعي (12 باباً • R02)"
        : o.orderCode === "ORD-2026-0051"
          ? "الشاشة 07 (20 باباً • BOM)"
          : o.orderCode === "ORD-2026-0060"
            ? "اختبار إذن التسليم (6/6 جاهز)"
            : o.sourceKind === "live_db"
              ? `حي (${totalDoors} باباً)`
              : o.completeness.hasApprovedSpecs
                ? "مستورد JSON"
                : "مستورد — بيانات ناقصة";

    return {
      orderCode: o.orderCode,
      customerName: o.customer.name,
      totalDoors,
      readyDoors,
      orderStatusLabelAr: o.orderStatusLabelAr,
      currentSpecVersion: o.currentSpecVersion,
      sourceKind: o.sourceKind,
      scenarioBadgeAr,
      deliveryEligible: o.deliveryPermit.eligible,
    };
  });

  const printLogs: DocumentPrintLogDto[] = printLogsRaw.map((log) => ({
    id: log.id,
    orderCode: log.orderCode,
    documentType: log.documentType as DocumentTabKey,
    documentRef: log.documentRef,
    specVersion: log.specVersion,
    actorName: log.actorName,
    actorRole: normalizeDocumentRole(log.actorRole),
    eventKind: log.eventKind,
    eventLabelAr: log.eventLabelAr,
    labelSizeMm: log.labelSizeMm,
    printMode: (log.printMode as LabelPrintMode | null) ?? null,
    selectedDoorCount: log.selectedDoorCount,
    copiesPerLabel: log.copiesPerLabel,
    notesAr: log.notesAr,
    occurredAt: log.occurredAt.toISOString(),
  }));

  return {
    activeRole,
    activeOrder,
    availableOrders,
    printLogs,
  };
}

export interface DocumentActionInput {
  action: "LOG_PRINT_OPEN" | "IMPORT_ORDER_JSON" | "RESET_DOCUMENTS_DEMO";
  role?: string;
  orderCode?: string;
  documentType?: DocumentTabKey;
  documentRef?: string;
  specVersion?: string;
  labelSizeMm?: string | null;
  printMode?: LabelPrintMode | null;
  selectedDoorCount?: number | null;
  copiesPerLabel?: number | null;
  notesAr?: string | null;
  rawJson?: string;
  sourceLabel?: string;
}

export async function executeDocumentsAction(input: DocumentActionInput): Promise<{
  ok: boolean;
  messageAr: string;
  warningsAr?: string[];
  workspace: DocumentWorkspaceResponse;
}> {
  const role = normalizeDocumentRole(input.role);
  const roleMeta = DOCUMENT_ROLE_META[role];

  if (input.action === "LOG_PRINT_OPEN") {
    const orderCode = (input.orderCode ?? "ORD-2026-0042").trim().toUpperCase();
    const documentType: DocumentTabKey =
      input.documentType === "qr_labels" ||
      input.documentType === "material_issue" ||
      input.documentType === "account_statement"
        ? input.documentType
        : "work_order";

    // Strict honesty: NEVER log "printed successfully" — only opening preview / print dialog!
    // NEVER mutates inventory or production status!
    await prisma.documentPrintLog.create({
      data: {
        orderCode,
        documentType,
        documentRef: input.documentRef ?? `${documentType.toUpperCase()}-${orderCode}`,
        specVersion: input.specVersion ?? "SPEC-V2",
        actorName: roleMeta.actorName,
        actorRole: role,
        eventKind: "PRINT_DIALOG_OPENED",
        eventLabelAr: "تم فتح معاينة / نافذة الطباعة (لا يثبت خروج الورق فعلياً ولا يخصم المخزون)",
        labelSizeMm: input.labelSizeMm ?? null,
        printMode: input.printMode ?? null,
        selectedDoorCount:
          typeof input.selectedDoorCount === "number" ? input.selectedDoorCount : null,
        copiesPerLabel:
          typeof input.copiesPerLabel === "number" ? input.copiesPerLabel : null,
        notesAr: input.notesAr ?? null,
      },
    });

    const workspace = await getDocumentsWorkspace({ orderCode, role });
    return {
      ok: true,
      messageAr:
        "تم توثيق فتح نافذة الطباعة في سجل النشاط (دون الادعاء بإتمام الطباعة الفيزيائية أو خصم المخزون).",
      workspace,
    };
  }

  if (input.action === "IMPORT_ORDER_JSON") {
    if (!roleMeta.canImportJson) {
      const workspace = await getDocumentsWorkspace({ orderCode: input.orderCode, role });
      return {
        ok: false,
        messageAr: "الدور الحالي لا يملك صلاحية استيراد ملفات الطلبات JSON.",
        workspace,
      };
    }

    const parsed = parseImportedOrderJson(
      input.rawJson ?? "",
      SEEDED_APPROVAL_MATERIALS
    );
    if (!parsed.ok) {
      const workspace = await getDocumentsWorkspace({ orderCode: input.orderCode, role });
      return {
        ok: false,
        messageAr: parsed.errorAr,
        workspace,
      };
    }

    const orderPayload = parsed.order;
    await prisma.documentImportedOrder.upsert({
      where: { orderCode: orderPayload.orderCode },
      update: {
        sourceLabel: input.sourceLabel ?? "استيراد JSON يدوي",
        payloadJson: orderPayload as unknown as Prisma.InputJsonValue,
        importedBy: roleMeta.actorName,
        importedAt: new Date(),
      },
      create: {
        orderCode: orderPayload.orderCode,
        sourceLabel: input.sourceLabel ?? "استيراد JSON يدوي",
        payloadJson: orderPayload as unknown as Prisma.InputJsonValue,
        importedBy: roleMeta.actorName,
      },
    });

    const workspace = await getDocumentsWorkspace({
      orderCode: orderPayload.orderCode,
      role,
    });

    return {
      ok: true,
      messageAr:
        parsed.warningsAr.length > 0
          ? `تم استيراد الطلب ${orderPayload.orderCode} مع رصد ${parsed.warningsAr.length} ملاحظات نقص بيانات (دون اختلاق بيانات مفقودة).`
          : `تم استيراد الطلب المعتمد ${orderPayload.orderCode} وتوليد رموز QR بنجاح.`,
      warningsAr: parsed.warningsAr,
      workspace,
    };
  }

  if (input.action === "RESET_DOCUMENTS_DEMO") {
    await prisma.documentImportedOrder.deleteMany();
    await prisma.documentPrintLog.deleteMany();
    const workspace = await getDocumentsWorkspace({
      orderCode: "ORD-2026-0042",
      role,
    });
    return {
      ok: true,
      messageAr: "تمت إعادة تهيئة مركز المستندات والطباعة إلى الحالة المرجعية.",
      workspace,
    };
  }

  const workspace = await getDocumentsWorkspace({ orderCode: input.orderCode, role });
  return {
    ok: false,
    messageAr: "إجراء غير مدعوم.",
    workspace,
  };
}
