import { NextResponse } from "next/server";
import { resolvePricingTier } from "@/domain/wpc/pricing-engine";
import { rfqSubmissionSchema } from "@/domain/wpc/validation";
import { createRfqRecordDb } from "@/lib/db/mes-repository";
import { createRfqRecord } from "@/lib/rfq-store";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = rfqSubmissionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "VALIDATION_FAILED",
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    let record;
    let persistedToDb = false;

    try {
      record = await createRfqRecordDb(parsed.data);
      persistedToDb = true;
    } catch {
      // Fallback gracefully if DB is unavailable in isolated non-DB environments
      record = createRfqRecord(parsed.data);
    }

    const matchedTier = resolvePricingTier(record.estimatedQuantity);

    return NextResponse.json(
      {
        ok: true,
        persistedToDb,
        referenceId: record.referenceId,
        createdAt: record.createdAt,
        status: record.status,
        tier: {
          id: matchedTier.id,
          name: matchedTier.name,
          discountPercentage: Math.round(matchedTier.discountRate * 100),
        },
        estimatedQuantity: record.estimatedQuantity,
        estimatedTotalSar: record.estimatedTotalSar,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "MALFORMED_JSON_BODY" },
      { status: 400 }
    );
  }
}
