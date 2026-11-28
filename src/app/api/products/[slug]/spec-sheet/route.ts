import { NextResponse } from "next/server";
import { getDoorBySlug } from "@/domain/wpc/pricing-engine";
import type {
  CoreOptionId,
  DimensionOptionId,
  FrameOptionId,
  HandleOptionId,
  WallThicknessOptionId,
} from "@/domain/wpc/types";
import { generateDoorSpecSheetPdf } from "@/lib/pdf/spec-sheet-generator";

const VALID_CORES = new Set<CoreOptionId>([
  "standard-45",
  "acoustic-45",
  "project-50",
]);
const VALID_DIMS = new Set<DimensionOptionId>(["90x210", "100x220", "100x240"]);
const VALID_FRAMES = new Set<FrameOptionId>([
  "wpc-standard",
  "aluminum-concealed",
]);
const VALID_HANDLES = new Set<HandleOptionId>([
  "matte-black-mag",
  "brushed-bronze-mag",
  "champagne-gold-mag",
  "satin-chrome-316",
]);
const VALID_WALLS = new Set<WallThicknessOptionId>([
  "10-14cm",
  "15-20cm",
  "21-26cm",
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const door = getDoorBySlug(slug);

  if (!door) {
    return NextResponse.json(
      {
        error: "PRODUCT_NOT_FOUND",
        message: `Door slug '${slug}' was not found in SINDEAN catalog.`,
      },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const finishId = searchParams.get("finishId") ?? door.defaultFinishId;
  const coreRaw = searchParams.get("coreId") as CoreOptionId | null;
  const dimRaw = searchParams.get("dimensionId") as DimensionOptionId | null;
  const frameRaw = searchParams.get("frameId") as FrameOptionId | null;
  const handleRaw = searchParams.get("handleId") as HandleOptionId | null;
  const wallRaw = searchParams.get(
    "wallThicknessId"
  ) as WallThicknessOptionId | null;
  const qtyRaw = Number(searchParams.get("qty") ?? "1");
  const includeInstallation = searchParams.get("install") === "1";

  const pdfBytes = await generateDoorSpecSheetPdf({
    door,
    finishId,
    coreId: coreRaw && VALID_CORES.has(coreRaw) ? coreRaw : "standard-45",
    dimensionId: dimRaw && VALID_DIMS.has(dimRaw) ? dimRaw : "90x210",
    frameId: frameRaw && VALID_FRAMES.has(frameRaw) ? frameRaw : "wpc-standard",
    handleId:
      handleRaw && VALID_HANDLES.has(handleRaw)
        ? handleRaw
        : door.defaultHandleId,
    wallThicknessId:
      wallRaw && VALID_WALLS.has(wallRaw) ? wallRaw : "10-14cm",
    quantity: Number.isFinite(qtyRaw) ? Math.max(1, Math.floor(qtyRaw)) : 1,
    includeInstallation,
  });

  const safeFilename = `SINDEAN-${door.sku}-SpecSheet.pdf`;

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "no-store",
    },
  });
}
