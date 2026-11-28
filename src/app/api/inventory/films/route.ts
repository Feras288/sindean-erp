import { NextResponse } from "next/server";
import { getPublicFilmAvailabilityForConfigurator } from "@/lib/db/inventory-service";

/**
 * Public sanitized decorative film availability endpoint for Screen 03 (/configurator)
 * and external clients. Never exposes internal warehouse stock quantities or ledger rows.
 */
export async function GET() {
  try {
    const data = await getPublicFilmAvailabilityForConfigurator();
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    console.error("[GET /api/inventory/films]", err);
    return NextResponse.json(
      { error: "تعذر تحميل حالة إتاحة أفلام التشطيب." },
      { status: 500 }
    );
  }
}
