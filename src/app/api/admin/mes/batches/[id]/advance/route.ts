import { NextResponse } from "next/server";
import { z } from "zod";
import { MES_STAGES_ORDER } from "@/domain/mes/stages";
import { requireLegacyMesSession } from "@/lib/auth/legacy-mes-guard";
import { advanceMesBatchStage } from "@/lib/db/mes-repository";

const advanceSchema = z.object({
  targetStage: z.enum(MES_STAGES_ORDER),
  station: z.string().trim().max(120).optional(),
  notesAr: z.string().trim().min(3).max(400),
  notesEn: z.string().trim().max(400).optional(),
  qcMetric: z.string().trim().max(120).optional(),
  qcLaserPassed: z.boolean().optional(),
  qcDensityKgM3: z.coerce.number().int().min(500).max(950).optional(),
  qcMoisturePct: z.coerce.number().min(0.05).max(5).optional(),
});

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
    const body = await request.json();
    const parsed = advanceSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "INVALID_STAGE_PAYLOAD",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const updated = await advanceMesBatchStage(id, {
      ...parsed.data,
      operatorName: session.operatorName,
    });

    return NextResponse.json(
      {
        ok: true,
        batch: {
          id: updated.id,
          batchCode: updated.batchCode,
          qrSerial: updated.qrSerial,
          currentStage: updated.currentStage,
          qcLaserPassed: updated.qcLaserPassed,
          warrantyActivatedAt: updated.warrantyActivatedAt?.toISOString() ?? null,
          warrantyExpiresAt: updated.warrantyExpiresAt?.toISOString() ?? null,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof Error && err.message === "BATCH_NOT_FOUND") {
      return NextResponse.json(
        { ok: false, error: "BATCH_NOT_FOUND" },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { ok: false, error: "ADVANCE_STAGE_FAILED" },
      { status: 500 }
    );
  }
}
