import { MesStage } from "@prisma/client";
import QRCode from "qrcode";
import { DOOR_CATALOG, PRICING_TIERS } from "@/data/catalog";
import {
  MES_STAGE_METADATA,
  getStageIndex,
  type MesStageId,
} from "@/domain/mes/stages";
import {
  calculateTieredQuote,
  resolvePricingTier,
} from "@/domain/wpc/pricing-engine";
import type {
  DoorCategory,
  DoorModel,
  DoorTechnicalSpecs,
  FinishSwatch,
  HandleOptionId,
  PricingTier,
  PricingTierId,
  RfqRecord,
  RfqSubmissionInput,
} from "@/domain/wpc/types";
import { prisma } from "./prisma";

export async function getCatalogDoorsFromDb(): Promise<DoorModel[]> {
  try {
    const rows = await prisma.doorSeries.findMany({
      where: { isActive: true },
      orderBy: { featuredRank: "asc" },
    });
    if (rows.length === 0) return DOOR_CATALOG;

    return rows.map((row) => ({
      id: row.id,
      sku: row.sku,
      slug: row.slug,
      name: { ar: row.nameAr, en: row.nameEn },
      subtitle: { ar: row.subtitleAr, en: row.subtitleEn },
      description: { ar: row.descriptionAr, en: row.descriptionEn },
      category: row.category as Exclude<DoorCategory, "all">,
      secondaryTags: row.secondaryTags as Exclude<DoorCategory, "all">[],
      badge:
        row.badgeAr && row.badgeEn
          ? { ar: row.badgeAr, en: row.badgeEn }
          : undefined,
      baseRetailPriceSar: Number((row.baseRetailPriceHalala / 100).toFixed(2)),
      image: row.image,
      defaultFinishId: row.defaultFinishId,
      defaultHandleId: row.defaultHandleId as HandleOptionId,
      finishes: row.finishesJson as unknown as FinishSwatch[],
      specs: row.specsJson as unknown as DoorTechnicalSpecs,
      idealFor: { ar: row.idealForAr, en: row.idealForEn },
      recommendedSpaces: row.recommendedSpacesJson as unknown as {
        ar: string[];
        en: string[];
      },
      engineeringHighlights: row.engineeringHighlightsJson as unknown as {
        ar: string[];
        en: string[];
      },
      featuredRank: row.featuredRank,
    }));
  } catch {
    return DOOR_CATALOG;
  }
}

export async function getPricingTiersFromDb(): Promise<PricingTier[]> {
  try {
    const rows = await prisma.volumePricingTier.findMany({
      orderBy: { sortOrder: "asc" },
    });
    if (rows.length === 0) return PRICING_TIERS;

    return rows.map((row) => ({
      id: row.id as PricingTierId,
      minQty: row.minQty,
      maxQty: row.maxQty,
      discountRate: row.discountBps / 10000,
      installationUnitSar: Number((row.installationUnitHalala / 100).toFixed(2)),
      name: { ar: row.nameAr, en: row.nameEn },
      shortLabel: { ar: row.shortLabelAr, en: row.shortLabelEn },
      audience: { ar: row.audienceAr, en: row.audienceEn },
      perks: row.perksJson as unknown as { ar: string[]; en: string[] },
    }));
  } catch {
    return PRICING_TIERS;
  }
}

export async function createRfqRecordDb(
  input: RfqSubmissionInput
): Promise<RfqRecord> {
  const totalQty =
    input.cartSnapshot && input.cartSnapshot.length > 0
      ? input.cartSnapshot.reduce((acc, item) => acc + item.quantity, 0)
      : input.estimatedQuantity;

  const tier = resolvePricingTier(totalQty);
  const year = new Date().getFullYear();

  let estimatedTotalSar: number | undefined;
  if (input.doorModelId) {
    try {
      const quote = calculateTieredQuote({
        doorId: input.doorModelId,
        quantity: totalQty,
        coreId: "standard-45",
        dimensionId: "90x210",
        frameId: "wpc-standard",
        includeInstallation: Boolean(input.includeInstallation),
        customerTrack: input.customerTrack,
      });
      estimatedTotalSar = quote.grandTotalSar;
    } catch {
      estimatedTotalSar = undefined;
    }
  }

  const count = await prisma.rfqRequest.count();
  const suffix = String(1040 + count + Math.floor(Math.random() * 7)).padStart(
    4,
    "0"
  );
  let referenceId = `SND-RFQ-${year}-${suffix}`;

  // Ensure uniqueness cleanly even under concurrent inserts
  const collision = await prisma.rfqRequest.findUnique({
    where: { referenceId },
    select: { id: true },
  });
  if (collision) {
    referenceId = `SND-RFQ-${year}-${String(Date.now()).slice(-4)}`;
  }

  const status =
    input.customerTrack === "homeowner"
      ? "received"
      : "assigned_sales_engineer";

  const created = await prisma.rfqRequest.create({
    data: {
      referenceId,
      fullName: input.fullName,
      companyName: input.companyName || null,
      phone: input.phone,
      email: input.email,
      city: input.city,
      customerTrack: input.customerTrack,
      estimatedQuantity: totalQty,
      doorModelId: input.doorModelId ?? null,
      notes: input.notes ?? null,
      includeInstallation: Boolean(input.includeInstallation),
      tierId: tier.id,
      estimatedTotalHalala:
        estimatedTotalSar !== undefined
          ? Math.round(estimatedTotalSar * 100)
          : null,
      cartSnapshotJson: input.cartSnapshot
        ? (input.cartSnapshot as unknown as object)
        : undefined,
      status,
    },
  });

  return {
    ...input,
    estimatedQuantity: created.estimatedQuantity,
    referenceId: created.referenceId,
    createdAt: created.createdAt.toISOString(),
    tierId: created.tierId as PricingTierId,
    estimatedTotalSar,
    status: created.status as "received" | "assigned_sales_engineer",
  };
}

export interface TrackingBatchDto {
  id: string;
  batchCode: string;
  qrSerial: string;
  qrSvg: string;
  productionLine: string;
  roomTag: string;
  doorCount: number;
  currentStage: MesStageId;
  qcLaserPassed: boolean;
  qcDensityKgM3: number | null;
  qcMoisturePct: number | null;
  warrantyActivatedAt: string | null;
  warrantyExpiresAt: string | null;
  events: Array<{
    id: string;
    stage: MesStageId;
    station: string;
    operatorName: string;
    notesAr: string;
    notesEn: string;
    qcMetric: string | null;
    recordedAt: string;
  }>;
}

export interface TrackingResultDto {
  orderNumber: string;
  rfqReferenceId: string | null;
  customerName: string;
  companyName: string | null;
  customerTrack: string;
  city: string;
  projectName: string;
  finishCode: string;
  coreSpec: string;
  dimensionSpec: string;
  frameSpec: string;
  totalDoors: number;
  appliedTierId: string;
  grandTotalSar: number;
  priority: string;
  targetDeliveryDate: string;
  currentStage: MesStageId;
  createdAt: string;
  doorSeries: {
    id: string;
    sku: string;
    slug: string;
    nameAr: string;
    nameEn: string;
    image: string;
  };
  batches: TrackingBatchDto[];
}

export async function lookupMesTracking(
  rawCode: string,
  baseUrl = "http://localhost:3000"
): Promise<TrackingResultDto | null> {
  const code = rawCode.trim();
  if (!code) return null;

  const order = await prisma.manufacturingOrder.findFirst({
    where: {
      OR: [
        { orderNumber: { equals: code, mode: "insensitive" } },
        { rfqReferenceId: { equals: code, mode: "insensitive" } },
        {
          batches: {
            some: {
              OR: [
                { batchCode: { equals: code, mode: "insensitive" } },
                { qrSerial: { equals: code, mode: "insensitive" } },
              ],
            },
          },
        },
      ],
    },
    include: {
      doorSeries: {
        select: {
          id: true,
          sku: true,
          slug: true,
          nameAr: true,
          nameEn: true,
          image: true,
        },
      },
      batches: {
        include: {
          events: {
            orderBy: { recordedAt: "asc" },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!order) return null;

  const batchesWithQr: TrackingBatchDto[] = await Promise.all(
    order.batches.map(async (batch) => {
      const qrPayload = `${baseUrl}/track?code=${encodeURIComponent(batch.qrSerial)}`;
      const qrSvg = await QRCode.toString(qrPayload, {
        type: "svg",
        margin: 1,
        width: 148,
        color: {
          dark: "#171412",
          light: "#FAF8F5",
        },
      });

      return {
        id: batch.id,
        batchCode: batch.batchCode,
        qrSerial: batch.qrSerial,
        qrSvg,
        productionLine: batch.productionLine,
        roomTag: batch.roomTag,
        doorCount: batch.doorCount,
        currentStage: batch.currentStage as MesStageId,
        qcLaserPassed: batch.qcLaserPassed,
        qcDensityKgM3: batch.qcDensityKgM3,
        qcMoisturePct: batch.qcMoisturePct,
        warrantyActivatedAt: batch.warrantyActivatedAt?.toISOString() ?? null,
        warrantyExpiresAt: batch.warrantyExpiresAt?.toISOString() ?? null,
        events: batch.events.map((ev) => ({
          id: ev.id,
          stage: ev.stage as MesStageId,
          station: ev.station,
          operatorName: ev.operatorName,
          notesAr: ev.notesAr,
          notesEn: ev.notesEn,
          qcMetric: ev.qcMetric,
          recordedAt: ev.recordedAt.toISOString(),
        })),
      };
    })
  );

  return {
    orderNumber: order.orderNumber,
    rfqReferenceId: order.rfqReferenceId,
    customerName: order.customerName,
    companyName: order.companyName,
    customerTrack: order.customerTrack,
    city: order.city,
    projectName: order.projectName,
    finishCode: order.finishCode,
    coreSpec: order.coreSpec,
    dimensionSpec: order.dimensionSpec,
    frameSpec: order.frameSpec,
    totalDoors: order.totalDoors,
    appliedTierId: order.appliedTierId,
    grandTotalSar: Number((order.grandTotalHalala / 100).toFixed(2)),
    priority: order.priority,
    targetDeliveryDate: order.targetDeliveryDate.toISOString(),
    currentStage: order.currentStage as MesStageId,
    createdAt: order.createdAt.toISOString(),
    doorSeries: order.doorSeries,
    batches: batchesWithQr,
  };
}

export async function listTrackingSamples() {
  const batches = await prisma.mesBatch.findMany({
    take: 6,
    orderBy: { updatedAt: "desc" },
    include: {
      order: {
        select: {
          orderNumber: true,
          projectName: true,
          city: true,
          totalDoors: true,
          customerTrack: true,
        },
      },
    },
  });

  return batches.map((b) => ({
    orderNumber: b.order.orderNumber,
    batchCode: b.batchCode,
    qrSerial: b.qrSerial,
    projectName: b.order.projectName,
    city: b.order.city,
    totalDoors: b.order.totalDoors,
    customerTrack: b.order.customerTrack,
    currentStage: b.currentStage as MesStageId,
  }));
}

export async function listMesDashboardData() {
  const [batches, rfqs, doorCount, tierCount] = await Promise.all([
    prisma.mesBatch.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        order: {
          include: {
            doorSeries: {
              select: { id: true, sku: true, nameAr: true, nameEn: true },
            },
          },
        },
        events: {
          orderBy: { recordedAt: "desc" },
          take: 3,
        },
      },
    }),
    prisma.rfqRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.doorSeries.count(),
    prisma.volumePricingTier.count(),
  ]);

  const totalDoorsInPipeline = batches.reduce((acc, b) => acc + b.doorCount, 0);
  const qcCheckedCount = batches.filter(
    (b) => getStageIndex(b.currentStage as MesStageId) >= 3
  ).length;
  const qcPassedCount = batches.filter((b) => b.qcLaserPassed).length;
  const installedCount = batches.filter(
    (b) => b.currentStage === MesStage.INSTALLED
  ).length;
  const pendingRfqsCount = rfqs.filter(
    (r) => r.status !== "converted_to_order"
  ).length;

  return {
    kpis: {
      activeBatches: batches.length,
      totalDoorsInPipeline,
      qcPassRatePct:
        qcCheckedCount > 0
          ? Math.round((qcPassedCount / qcCheckedCount) * 100)
          : 100,
      installedBatches: installedCount,
      pendingRfqsCount,
      catalogSeriesCount: doorCount,
      pricingTiersCount: tierCount,
    },
    batches: batches.map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
      qrSerial: b.qrSerial,
      productionLine: b.productionLine,
      roomTag: b.roomTag,
      doorCount: b.doorCount,
      currentStage: b.currentStage as MesStageId,
      qcLaserPassed: b.qcLaserPassed,
      qcDensityKgM3: b.qcDensityKgM3,
      qcMoisturePct: b.qcMoisturePct,
      warrantyActivatedAt: b.warrantyActivatedAt?.toISOString() ?? null,
      warrantyExpiresAt: b.warrantyExpiresAt?.toISOString() ?? null,
      updatedAt: b.updatedAt.toISOString(),
      order: {
        id: b.order.id,
        orderNumber: b.order.orderNumber,
        customerName: b.order.customerName,
        companyName: b.order.companyName,
        customerTrack: b.order.customerTrack,
        city: b.order.city,
        projectName: b.order.projectName,
        totalDoors: b.order.totalDoors,
        appliedTierId: b.order.appliedTierId,
        grandTotalSar: Number((b.order.grandTotalHalala / 100).toFixed(2)),
        doorSeries: b.order.doorSeries,
      },
      latestEvent: b.events[0]
        ? {
            stage: b.events[0].stage as MesStageId,
            station: b.events[0].station,
            operatorName: b.events[0].operatorName,
            notesAr: b.events[0].notesAr,
            notesEn: b.events[0].notesEn,
            qcMetric: b.events[0].qcMetric,
            recordedAt: b.events[0].recordedAt.toISOString(),
          }
        : null,
    })),
    rfqs: rfqs.map((r) => ({
      id: r.id,
      referenceId: r.referenceId,
      fullName: r.fullName,
      companyName: r.companyName,
      phone: r.phone,
      email: r.email,
      city: r.city,
      customerTrack: r.customerTrack,
      estimatedQuantity: r.estimatedQuantity,
      doorModelId: r.doorModelId,
      tierId: r.tierId,
      estimatedTotalSar:
        r.estimatedTotalHalala !== null
          ? Number((r.estimatedTotalHalala / 100).toFixed(2))
          : null,
      status: r.status,
      convertedOrderNumber: r.convertedOrderNumber,
      notes: r.notes,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export interface AdvanceStageInput {
  targetStage: MesStageId;
  station?: string;
  operatorName: string;
  notesAr: string;
  notesEn?: string;
  qcMetric?: string;
  qcLaserPassed?: boolean;
  qcDensityKgM3?: number;
  qcMoisturePct?: number;
}

export async function advanceMesBatchStage(
  batchId: string,
  input: AdvanceStageInput
) {
  const existing = await prisma.mesBatch.findUnique({
    where: { id: batchId },
    include: { order: true },
  });

  if (!existing) {
    throw new Error("BATCH_NOT_FOUND");
  }

  const stageMeta = MES_STAGE_METADATA[input.targetStage];
  const now = new Date();
  const isInstalled = input.targetStage === "INSTALLED";
  const warrantyExpires = isInstalled
    ? new Date(now.getFullYear() + 15, now.getMonth(), now.getDate())
    : existing.warrantyExpiresAt;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.mesStageEvent.create({
      data: {
        batchId: existing.id,
        stage: input.targetStage as MesStage,
        station: input.station?.trim() || stageMeta.defaultStation,
        operatorName: input.operatorName,
        notesAr: input.notesAr.trim(),
        notesEn: input.notesEn?.trim() || input.notesAr.trim(),
        qcMetric: input.qcMetric?.trim() || null,
      },
    });

    const nextBatch = await tx.mesBatch.update({
      where: { id: existing.id },
      data: {
        currentStage: input.targetStage as MesStage,
        qcLaserPassed:
          input.qcLaserPassed !== undefined
            ? input.qcLaserPassed
            : input.targetStage === "LASER_QC" ||
                getStageIndex(input.targetStage) > 3
              ? true
              : existing.qcLaserPassed,
        qcDensityKgM3:
          input.qcDensityKgM3 !== undefined
            ? input.qcDensityKgM3
            : existing.qcDensityKgM3,
        qcMoisturePct:
          input.qcMoisturePct !== undefined
            ? input.qcMoisturePct
            : existing.qcMoisturePct,
        warrantyActivatedAt: isInstalled
          ? existing.warrantyActivatedAt ?? now
          : existing.warrantyActivatedAt,
        warrantyExpiresAt: warrantyExpires,
      },
    });

    await tx.manufacturingOrder.update({
      where: { id: existing.orderId },
      data: {
        currentStage: input.targetStage as MesStage,
      },
    });

    return nextBatch;
  });

  return updated;
}

export async function convertRfqToManufacturingOrder(
  rfqId: string,
  operatorName: string
) {
  const rfq = await prisma.rfqRequest.findUnique({ where: { id: rfqId } });
  if (!rfq) {
    throw new Error("RFQ_NOT_FOUND");
  }
  if (rfq.convertedOrderNumber) {
    throw new Error("RFQ_ALREADY_CONVERTED");
  }

  const doorId =
    rfq.doorModelId && DOOR_CATALOG.some((d) => d.id === rfq.doorModelId)
      ? rfq.doorModelId
      : DOOR_CATALOG[0]!.id;
  const door = DOOR_CATALOG.find((d) => d.id === doorId) ?? DOOR_CATALOG[0]!;

  const quote = calculateTieredQuote({
    doorId: door.id,
    quantity: Math.max(1, rfq.estimatedQuantity),
    coreId: "standard-45",
    dimensionId: "90x210",
    frameId: "wpc-standard",
    includeInstallation: rfq.includeInstallation,
    customerTrack: rfq.customerTrack as
      | "homeowner"
      | "contractor"
      | "developer"
      | "distributor",
  });

  const year = new Date().getFullYear();
  const suffix = String(Math.floor(1000 + Math.random() * 8999));
  const orderNumber = `SND-ORD-${year}-${suffix}`;
  const batchCode = `MES-RYD-${year}-${suffix}`;
  const qrSerial = `SND-QR-${year}-${suffix}-A01`;
  const targetDeliveryDate = new Date(
    Date.now() + quote.leadTime.maxDays * 86400 * 1000
  );

  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.manufacturingOrder.create({
      data: {
        orderNumber,
        rfqReferenceId: rfq.referenceId,
        customerName: rfq.fullName,
        companyName: rfq.companyName,
        customerTrack: rfq.customerTrack,
        city: rfq.city,
        projectName: rfq.companyName
          ? `${rfq.companyName} — ${rfq.city}`
          : `طلب ${rfq.fullName} — ${rfq.city}`,
        doorSeriesId: door.id,
        finishCode: door.finishes[0]!.code,
        coreSpec: "standard-45",
        dimensionSpec: "90x210",
        frameSpec: "wpc-standard",
        totalDoors: rfq.estimatedQuantity,
        appliedTierId: quote.tier.id,
        grandTotalHalala: Math.round(quote.grandTotalSar * 100),
        priority: rfq.estimatedQuantity >= 50 ? "priority_b2b" : "standard",
        targetDeliveryDate,
        currentStage: MesStage.ORDER_CONFIRMED,
        batches: {
          create: {
            batchCode,
            qrSerial,
            productionLine:
              rfq.estimatedQuantity >= 50
                ? "EXT-LINE-01 • CNC-B2B"
                : "B2C-EXPRESS-01",
            roomTag: rfq.notes?.slice(0, 80) || `توريد ${rfq.city}`,
            doorCount: rfq.estimatedQuantity,
            currentStage: MesStage.ORDER_CONFIRMED,
            qcLaserPassed: false,
            events: {
              create: {
                stage: MesStage.ORDER_CONFIRMED,
                station: "Riyadh ERP Planning Desk",
                operatorName,
                notesAr: `تم تحويل عرض السعر ${rfq.referenceId} إلى أمر تصنيع رسمي وتوليد رمز MES QR (${rfq.estimatedQuantity} باب).`,
                notesEn: `Converted RFQ ${rfq.referenceId} into official MES Work Order (${rfq.estimatedQuantity} doors).`,
                qcMetric: `Tier ${quote.tier.id.toUpperCase()} • -${quote.discountPercentage}%`,
              },
            },
          },
        },
      },
      include: { batches: true },
    });

    await tx.rfqRequest.update({
      where: { id: rfq.id },
      data: {
        status: "converted_to_order",
        convertedOrderNumber: orderNumber,
      },
    });

    return order;
  });

  return result;
}
