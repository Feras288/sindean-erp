import { NextResponse } from "next/server";
import { extractSessionFromRequest } from "@/lib/auth/mes-session";
import { convertRfqToManufacturingOrder } from "@/lib/db/mes-repository";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = extractSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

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
