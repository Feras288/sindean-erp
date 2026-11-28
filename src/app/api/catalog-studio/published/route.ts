import { NextResponse } from "next/server";
import { getPublishedCatalogForConsumers } from "@/lib/db/catalog-studio-service";

/**
 * Published SINDEAN Catalog Consumer Endpoint for Screen 03 (/configurator),
 * Screen 07 (/approval), Screen 08 (/revisions), and external portals.
 * Never leaks unpublished draft changes.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeInternal = searchParams.get("scope") === "internal_factory";
    const data = await getPublishedCatalogForConsumers(includeInternal);
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    console.error("[GET /api/catalog-studio/published]", err);
    return NextResponse.json(
      { error: "تعذر تحميل الإصدار المنشور من الكتالوج." },
      { status: 500 }
    );
  }
}
