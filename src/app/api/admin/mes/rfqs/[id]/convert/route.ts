import { NextResponse } from "next/server";
import { requireLegacyMesSession } from "@/lib/auth/legacy-mes-guard";
import { convertRfqToManufacturingOrder } from "@/lib/db/mes-repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  // P0-6: disabled in locked-down production; shared-PIN session required otherwise.
  const guard = requireLegacyMesSession(request);
  if (!guard.ok) return guard.response;
  const session = guard.session;

  try {
    const { id } = await context.params;
    const order = await convertRfqToManufacturingOrder(
      id,
      session.operatorName
    );

    return NextResponse.json(
      {
        ok: true,
        orderNumber: order.orderNumber,
        batchCode: order.batches[0]?.batchCode ?? null,
        qrSerial: order.batches[0]?.qrSerial ?? null,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message === "RFQ_NOT_FOUND") {
      return NextResponse.json(
        { ok: false, error: "RFQ_NOT_FOUND" },
        { status: 404 }
      );
    }
    if (err instanceof Error && err.message === "RFQ_ALREADY_CONVERTED") {
      return NextResponse.json(
        { ok: false, error: "RFQ_ALREADY_CONVERTED" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { ok: false, error: "RFQ_CONVERSION_FAILED" },
      { status: 500 }
    );
  }
}
