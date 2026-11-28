import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  CORE_OPTIONS,
  DIMENSION_OPTIONS,
  FRAME_OPTIONS,
  HANDLE_OPTIONS,
  PRICING_TIERS,
  WALL_THICKNESS_OPTIONS,
} from "@/data/catalog";
import {
  calculateTieredQuote,
  getTierUnitPriceForDoor,
} from "@/domain/wpc/pricing-engine";
import type {
  CoreOptionId,
  DimensionOptionId,
  DoorModel,
  FrameOptionId,
  HandleOptionId,
  WallThicknessOptionId,
} from "@/domain/wpc/types";

export interface SpecSheetConfig {
  door: DoorModel;
  finishId?: string;
  coreId?: CoreOptionId;
  dimensionId?: DimensionOptionId;
  frameId?: FrameOptionId;
  handleId?: HandleOptionId;
  wallThicknessId?: WallThicknessOptionId;
  quantity?: number;
  includeInstallation?: boolean;
}

function formatSarAscii(amount: number): string {
  const num = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `SAR ${num}`;
}

/**
 * Generates an official vector PDF Technical Specification & Tiered Pricing Data Sheet
 * ready for Saudi architectural submittals (BOQ / Consultant Material Submittals).
 */
export async function generateDoorSpecSheetPdf(
  config: SpecSheetConfig
): Promise<Uint8Array> {
  const { door } = config;
  const finish =
    door.finishes.find((f) => f.id === config.finishId) ?? door.finishes[0]!;
  const coreId = config.coreId ?? "standard-45";
  const dimensionId = config.dimensionId ?? "90x210";
  const frameId = config.frameId ?? "wpc-standard";
  const handleId = config.handleId ?? door.defaultHandleId;
  const wallThicknessId = config.wallThicknessId ?? "10-14cm";
  const quantity = Math.min(5000, Math.max(1, Math.floor(config.quantity ?? 1)));
  const includeInstallation = Boolean(config.includeInstallation);

  const core = CORE_OPTIONS.find((c) => c.id === coreId) ?? CORE_OPTIONS[0]!;
  const dim =
    DIMENSION_OPTIONS.find((d) => d.id === dimensionId) ?? DIMENSION_OPTIONS[0]!;
  const frame = FRAME_OPTIONS.find((f) => f.id === frameId) ?? FRAME_OPTIONS[0]!;
  const handle =
    HANDLE_OPTIONS.find((h) => h.id === handleId) ?? HANDLE_OPTIONS[0]!;
  const wall =
    WALL_THICKNESS_OPTIONS.find((w) => w.id === wallThicknessId) ??
    WALL_THICKNESS_OPTIONS[0]!;

  const quote = calculateTieredQuote({
    doorId: door.id,
    quantity,
    coreId,
    dimensionId,
    frameId,
    handleId,
    wallThicknessId,
    includeInstallation,
    customerTrack: quantity >= 50 ? "contractor" : "homeowner",
  });

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`SINDEAN ${door.sku} - Technical Specification Sheet`);
  pdfDoc.setAuthor("SINDEAN WPC Doors Factory - Kingdom of Saudi Arabia");
  pdfDoc.setSubject(`WPC Door Architectural Datasheet - ${door.name.en}`);

  const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const oakInk = rgb(0.09, 0.08, 0.07);
  const bronze = rgb(0.72, 0.48, 0.24);
  const emerald = rgb(0.055, 0.42, 0.306);
  const muted = rgb(0.36, 0.33, 0.29);
  const stoneBg = rgb(0.96, 0.945, 0.925);
  const borderLight = rgb(0.87, 0.84, 0.8);
  const white = rgb(1, 1, 1);

  // Header Dark Obsidian Band
  page.drawRectangle({
    x: 0,
    y: height - 108,
    width,
    height: 108,
    color: oakInk,
  });

  page.drawText("SINDEAN WPC DOORS FACTORY", {
    x: 42,
    y: height - 42,
    size: 18,
    font: fontBold,
    color: white,
  });
  page.drawText("TECHNICAL DATA SHEET & OFFICIAL TIERED PRICING SCHEDULE", {
    x: 42,
    y: height - 62,
    size: 9.5,
    font: fontBold,
    color: bronze,
  });
  page.drawText("2nd Industrial City, Riyadh, Kingdom of Saudi Arabia  |  SASO & ISO 9001:2015", {
    x: 42,
    y: height - 82,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.84, 0.8, 0.76),
  });

  // SKU Badge on Top Right
  page.drawRectangle({
    x: width - 154,
    y: height - 68,
    width: 112,
    height: 30,
    color: bronze,
  });
  page.drawText(door.sku, {
    x: width - 140,
    y: height - 57,
    size: 11,
    font: fontBold,
    color: white,
  });

  // Product Title Block
  let cursorY = height - 142;
  page.drawText(door.name.en, {
    x: 42,
    y: cursorY,
    size: 16,
    font: fontBold,
    color: oakInk,
  });
  cursorY -= 18;
  page.drawText(door.subtitle.en, {
    x: 42,
    y: cursorY,
    size: 10,
    font: fontRegular,
    color: muted,
  });

  cursorY -= 16;
  page.drawLine({
    start: { x: 42, y: cursorY },
    end: { x: width - 42, y: cursorY },
    thickness: 1,
    color: borderLight,
  });

  // Section 1: Technical Specifications Matrix
  cursorY -= 24;
  page.drawText("1. WPC ARCHITECTURAL & MECHANICAL SPECIFICATIONS", {
    x: 42,
    y: cursorY,
    size: 10.5,
    font: fontBold,
    color: bronze,
  });

  const specRows: Array<[string, string, string, string]> = [
    ["Leaf Thickness", `${door.specs.thicknessMm} mm`, "Composite Density", `${door.specs.densityKgM3} kg/m3`],
    ["Water Absorption", `< ${door.specs.waterAbsorptionPct}% (72h test)`, "Acoustic Attenuation", `${door.specs.acousticRatingDb} dB`],
    ["Fire Classification", `Class ${door.specs.fireClass} (Flame Retardant)`, "Thermal Conductivity", door.specs.thermalConductivity.replace("·", ".")],
    ["Wall Adaptability", door.specs.wallThicknessRangeCm.replace("–", "-"), "Cycle Endurance", door.specs.cycleTestRating],
    ["Pest Resistance", "100% Termite & Rot Immune", "Factory Warranty", `${door.specs.warrantyYears} Years (MES QR)`],
  ];

  cursorY -= 14;
  for (let i = 0; i < specRows.length; i += 1) {
    const row = specRows[i]!;
    cursorY -= 22;
    if (i % 2 === 0) {
      page.drawRectangle({
        x: 42,
        y: cursorY - 6,
        width: width - 84,
        height: 22,
        color: stoneBg,
      });
    }
    page.drawText(row[0], { x: 50, y: cursorY, size: 8.5, font: fontBold, color: muted });
    page.drawText(row[1], { x: 162, y: cursorY, size: 8.5, font: fontRegular, color: oakInk });
    page.drawText(row[2], { x: 315, y: cursorY, size: 8.5, font: fontBold, color: muted });
    page.drawText(row[3], { x: 432, y: cursorY, size: 8.5, font: fontRegular, color: oakInk });
  }

  // Section 2: Active Configuration Summary
  cursorY -= 32;
  page.drawText("2. SELECTED DOOR CONFIGURATION", {
    x: 42,
    y: cursorY,
    size: 10.5,
    font: fontBold,
    color: bronze,
  });

  cursorY -= 14;
  page.drawRectangle({
    x: 42,
    y: cursorY - 76,
    width: width - 84,
    height: 76,
    color: stoneBg,
    borderColor: borderLight,
    borderWidth: 0.75,
  });

  const configPairs: Array<[string, string]> = [
    ["Surface Finish:", `${finish.name.en} (${finish.code})`],
    ["Core Specification:", core.name.en],
    ["Dimensions:", dim.name.en.replace("×", "x")],
    ["Wall Thickness:", wall.name.en.replace("–", "-")],
    ["Frame System:", frame.name.en],
    ["Hardware / Lock:", `${handle.name.en} (${handle.materialCode})`],
  ];

  configPairs.forEach(([label, val], idx) => {
    const colX = idx % 2 === 0 ? 52 : 310;
    const rowY = cursorY - 18 - Math.floor(idx / 2) * 22;
    page.drawText(label, { x: colX, y: rowY, size: 8, font: fontBold, color: muted });
    page.drawText(val.slice(0, 34), {
      x: colX + 84,
      y: rowY,
      size: 8,
      font: fontRegular,
      color: oakInk,
    });
  });

  // Section 3: 4-Tier Official Factory Pricing Schedule
  cursorY -= 106;
  page.drawText("3. OFFICIAL 4-TIER FACTORY VOLUME PRICING (CONFIGURED UNIT, EXCL. VAT)", {
    x: 42,
    y: cursorY,
    size: 10.5,
    font: fontBold,
    color: bronze,
  });

  cursorY -= 20;
  page.drawRectangle({
    x: 42,
    y: cursorY - 6,
    width: width - 84,
    height: 22,
    color: oakInk,
  });
  page.drawText("Volume Tier", { x: 52, y: cursorY, size: 8.5, font: fontBold, color: white });
  page.drawText("Quantity", { x: 245, y: cursorY, size: 8.5, font: fontBold, color: white });
  page.drawText("Discount", { x: 335, y: cursorY, size: 8.5, font: fontBold, color: white });
  page.drawText("Unit Price", { x: 405, y: cursorY, size: 8.5, font: fontBold, color: white });
  page.drawText("Install / Door", { x: 482, y: cursorY, size: 8.5, font: fontBold, color: white });

  for (let i = 0; i < PRICING_TIERS.length; i += 1) {
    const tier = PRICING_TIERS[i]!;
    const unit = getTierUnitPriceForDoor(quote.retailUnitManufacturingSar, tier);
    const isMatched = tier.id === quote.tier.id;
    cursorY -= 22;

    page.drawRectangle({
      x: 42,
      y: cursorY - 6,
      width: width - 84,
      height: 22,
      color: isMatched ? rgb(0.91, 0.965, 0.94) : i % 2 === 0 ? white : stoneBg,
      borderColor: borderLight,
      borderWidth: 0.4,
    });

    page.drawText(tier.name.en, {
      x: 52,
      y: cursorY,
      size: 8.2,
      font: isMatched ? fontBold : fontRegular,
      color: oakInk,
    });
    page.drawText(tier.shortLabel.en.replace("–", "-"), {
      x: 245,
      y: cursorY,
      size: 8.2,
      font: fontRegular,
      color: oakInk,
    });
    page.drawText(
      tier.discountRate > 0 ? `-${Math.round(tier.discountRate * 100)}%` : "Retail",
      {
        x: 335,
        y: cursorY,
        size: 8.2,
        font: fontBold,
        color: tier.discountRate > 0 ? emerald : muted,
      }
    );
    page.drawText(formatSarAscii(unit), {
      x: 405,
      y: cursorY,
      size: 8.2,
      font: fontBold,
      color: oakInk,
    });
    page.drawText(formatSarAscii(tier.installationUnitSar), {
      x: 482,
      y: cursorY,
      size: 8.2,
      font: fontRegular,
      color: muted,
    });
  }

  // Section 4: Instant Configured Quote Box
  cursorY -= 38;
  page.drawRectangle({
    x: 42,
    y: cursorY - 96,
    width: width - 84,
    height: 108,
    color: oakInk,
  });

  page.drawText(
    `4. ESTIMATED QUOTE FOR ${quantity} DOOR${quantity === 1 ? "" : "S"} (${quote.tier.name.en.toUpperCase()})`,
    {
      x: 54,
      y: cursorY - 8,
      size: 9.5,
      font: fontBold,
      color: bronze,
    }
  );

  const summaryLines: Array<[string, string]> = [
    ["Net Unit Price:", formatSarAscii(quote.effectiveUnitPriceSar)],
    ["Subtotal (Excl. VAT):", formatSarAscii(quote.subtotalBeforeVatSar)],
    ["KSA VAT (15% ZATCA):", formatSarAscii(quote.vatAmountSar)],
    ["Grand Total (Incl. 15% VAT):", formatSarAscii(quote.grandTotalSar)],
  ];

  summaryLines.forEach(([k, v], idx) => {
    const lineY = cursorY - 28 - idx * 17;
    page.drawText(k, {
      x: 54,
      y: lineY,
      size: idx === 3 ? 10 : 8.5,
      font: idx === 3 ? fontBold : fontRegular,
      color: idx === 3 ? white : rgb(0.84, 0.8, 0.76),
    });
    page.drawText(v, {
      x: 250,
      y: lineY,
      size: idx === 3 ? 10.5 : 8.5,
      font: fontBold,
      color: idx === 3 ? bronze : white,
    });
  });

  page.drawText("MES Lead Time Estimate:", {
    x: 375,
    y: cursorY - 28,
    size: 8.5,
    font: fontBold,
    color: bronze,
  });
  page.drawText(`${quote.leadTime.minDays}-${quote.leadTime.maxDays} Business Days`, {
    x: 375,
    y: cursorY - 44,
    size: 10,
    font: fontBold,
    color: white,
  });
  page.drawText(
    `Tiered Savings: ${formatSarAscii(quote.totalSavingsSar)}`,
    {
      x: 375,
      y: cursorY - 64,
      size: 8.5,
      font: fontBold,
      color: rgb(0.42, 0.88, 0.68),
    }
  );
  page.drawText(
    includeInstallation ? "Includes KSA Site Installation" : "Factory Supply Only",
    {
      x: 375,
      y: cursorY - 80,
      size: 8,
      font: fontRegular,
      color: rgb(0.84, 0.8, 0.76),
    }
  );

  // Footer
  page.drawLine({
    start: { x: 42, y: 66 },
    end: { x: width - 42, y: 66 },
    thickness: 0.75,
    color: borderLight,
  });
  page.drawText(
    `Generated on ${new Date().toISOString().slice(0, 10)}  |  SINDEAN WPC Doors Factory  |  sales@sindean.sa  |  9200-SINDEAN`,
    {
      x: 42,
      y: 48,
      size: 8,
      font: fontRegular,
      color: muted,
    }
  );
  page.drawText(
    "Compliance: SASO Compliant • Made in Saudi Arabia • ISO 9001:2015 • ZATCA Phase 2 E-Invoicing",
    {
      x: 42,
      y: 35,
      size: 7.5,
      font: fontRegular,
      color: muted,
    }
  );

  return pdfDoc.save();
}
