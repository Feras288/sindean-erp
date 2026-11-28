import { DEFAULT_DOOR_CONFIG } from "./config";
import { evaluateOrderLine } from "./pricing-bom";
import type {
  CpqOrderLine,
  DoorColorCode,
  DoorModelCode,
  HingeSide,
  LineEvaluation,
  SwingDirection,
} from "./types";

export interface BulkRowDraft {
  rowKey: string;
  openingWidthMm: number;
  openingHeightMm: number;
  wallThicknessMm: number;
  model: DoorModelCode;
  color: DoorColorCode;
  hingeSide: HingeSide;
  swingDirection: SwingDirection;
  quantity: number;
  locationNote: string;
}

export interface EvaluatedBulkRow {
  row: BulkRowDraft;
  line: CpqOrderLine;
  evaluation: LineEvaluation;
}

function parseModel(raw: string): DoorModelCode {
  const s = raw.trim().toLowerCase();
  if (s.includes("glass") || s.includes("زجاج")) return "GLASS-S";
  if (s.includes("line") || s.includes("خطوط") || s.includes("أفق")) return "LINE-H";
  return "FLAT";
}

function parseColor(raw: string): DoorColorCode {
  const s = raw.trim().toLowerCase();
  if (s.includes("white") || s.includes("أبيض") || s.includes("ابيض")) return "snow_white";
  if (s.includes("oak") || s.includes("بلوط")) return "light_oak";
  if (s.includes("teak") || s.includes("ساج")) return "natural_teak";
  if (s.includes("charcoal") || s.includes("gray") || s.includes("رمادي") || s.includes("فحمي"))
    return "charcoal_gray";
  if (s.includes("walnut") || s.includes("جوز") || s.includes("داكن")) return "dark_walnut";
  return DEFAULT_DOOR_CONFIG.color;
}

function parseSwing(raw: string): { hingeSide: HingeSide; swingDirection: SwingDirection } {
  const s = raw.trim().toLowerCase();
  const hingeSide: HingeSide =
    s.includes("left") || s.includes("يسار") ? "left" : "right";
  const swingDirection: SwingDirection =
    s.includes("pull") || s.includes("سحب") ? "pull" : "push";
  return { hingeSide, swingDirection };
}

function parseStrictNumber(raw: string, fallback: number): number {
  const cleaned = raw.trim().replace(/[^\d.-]/g, "");
  if (!cleaned) return fallback;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Parses pasted Excel (tab-separated), CSV (comma-separated), or semicolon-separated rows.
 * Expected column order (flexible):
 * Width, Height, Wall, Model, Color, Swing, Quantity, Location
 */
export function parseBulkPasteText(text: string): BulkRowDraft[] {
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rows: BulkRowDraft[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineStr = rawLines[i]!;
    const delimiter = lineStr.includes("\t")
      ? "\t"
      : lineStr.includes(";")
        ? ";"
        : ",";
    const cols = lineStr.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ""));

    // Skip Arabic/English header row if detected
    const firstLower = (cols[0] ?? "").toLowerCase();
    if (
      i === 0 &&
      (firstLower.includes("width") ||
        firstLower.includes("العرض") ||
        firstLower.includes("عرض"))
    ) {
      continue;
    }

    const swing = parseSwing(cols[5] ?? "");

    rows.push({
      rowKey: `BULK-${Date.now()}-${i + 1}`,
      openingWidthMm: parseStrictNumber(cols[0] ?? "", 900),
      openingHeightMm: parseStrictNumber(cols[1] ?? "", 2100),
      wallThicknessMm: parseStrictNumber(cols[2] ?? "", 150),
      model: parseModel(cols[3] ?? "FLAT"),
      color: parseColor(cols[4] ?? "light_oak"),
      hingeSide: swing.hingeSide,
      swingDirection: swing.swingDirection,
      quantity: parseStrictNumber(cols[6] ?? "", 1),
      locationNote: cols[7] ?? "",
    });
  }

  return rows;
}

export function bulkRowToOrderLine(row: BulkRowDraft, lineId: string): CpqOrderLine {
  return {
    lineId,
    quantity: row.quantity,
    locationNote: row.locationNote,
    notes: "",
    configuration: {
      ...DEFAULT_DOOR_CONFIG,
      openingWidthMm: row.openingWidthMm,
      openingHeightMm: row.openingHeightMm,
      wallThicknessMm: row.wallThicknessMm,
      model: row.model,
      color: row.color,
      hingeSide: row.hingeSide,
      swingDirection: row.swingDirection,
    },
  };
}

/**
 * Evaluates every bulk row using the EXACT SAME validation & pricing engine as individual door lines.
 * Invalid rows are never silently discarded.
 */
export function evaluateBulkRows(rows: BulkRowDraft[]): EvaluatedBulkRow[] {
  return rows.map((row, index) => {
    const line = bulkRowToOrderLine(row, `BULK-${String(index + 1).padStart(2, "0")}`);
    const evaluation = evaluateOrderLine(line);
    return { row, line, evaluation };
  });
}
