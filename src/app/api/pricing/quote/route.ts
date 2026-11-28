import { NextResponse } from "next/server";
import { DOOR_CATALOG } from "@/data/catalog";
import { calculateTieredQuote } from "@/domain/wpc/pricing-engine";
import { quoteRequestSchema } from "@/domain/wpc/validation";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = quoteRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_QUOTE_PAYLOAD",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const doorExists = DOOR_CATALOG.some((d) => d.id === parsed.data.doorId);
    if (!doorExists) {
      return NextResponse.json(
        {
          error: "DOOR_MODEL_NOT_FOUND",
          message: `Door model '${parsed.data.doorId}' does not exist in SINDEAN catalog.`,
        },
        { status: 404 }
      );
    }

    const quote = calculateTieredQuote(parsed.data);

    return NextResponse.json(
      {
        ok: true,
        quote,
        engineVersion: "sindean-pricing-v1",
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "MALFORMED_JSON_BODY" },
      { status: 400 }
    );
  }
}
