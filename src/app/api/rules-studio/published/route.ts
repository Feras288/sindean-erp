import { NextResponse } from "next/server";
import { getPublishedRulesForConsumers } from "@/lib/db/rules-studio-service";

/**
 * Published SINDEAN Rules & Station Policies Consumer Endpoint for downstream screens
 * (03-configurator, 10-production-board, 11-station, 12-quality, 13-delays).
 * Strictly exposes ONLY the currently PUBLISHED version (RULES-V*) — never unpublished drafts!
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeInternal = searchParams.get("scope") === "internal_factory";
    const data = await getPublishedRulesForConsumers(includeInternal);
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    console.error("[GET /api/rules-studio/published]", err);
    return NextResponse.json(
      { error: "تعذر تحميل الإصدار المنشور من القواعد وإعدادات المحطات." },
      { status: 500 }
    );
  }
}
