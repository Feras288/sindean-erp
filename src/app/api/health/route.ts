import { NextResponse } from "next/server";
import { DOOR_CATALOG, PRICING_TIERS } from "@/data/catalog";
import { prisma } from "@/lib/db/prisma";

export async function GET() {
  let databaseStatus: "connected" | "fallback" = "fallback";
  let catalogModels = DOOR_CATALOG.length;
  let pricingTiers = PRICING_TIERS.length;
  let activeOrders = 0;
  let mesBatches = 0;
  let rfqCount = 0;

  try {
    const [doors, tiers, orders, batches, rfqs] = await Promise.all([
      prisma.doorSeries.count(),
      prisma.volumePricingTier.count(),
      prisma.manufacturingOrder.count(),
      prisma.mesBatch.count(),
      prisma.rfqRequest.count(),
    ]);
    databaseStatus = "connected";
    if (doors > 0) catalogModels = doors;
    if (tiers > 0) pricingTiers = tiers;
    activeOrders = orders;
    mesBatches = batches;
    rfqCount = rfqs;
  } catch {
    databaseStatus = "fallback";
  }

  return NextResponse.json(
    {
      status: "ok",
      service: "sindean-platform",
      region: "KSA",
      database: databaseStatus,
      catalogModels,
      pricingTiers,
      activeOrders,
      mesBatches,
      rfqCount,
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
