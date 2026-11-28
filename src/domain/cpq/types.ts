export const CPQ_SCHEMA_VERSION = "1.0.0" as const;

export type CpqRoleContext = "sales_rep" | "distributor" | "coordinator";

export type DoorModelCode = "FLAT" | "LINE-H" | "GLASS-S";
export type DoorLeafType = "single" | "double";

export type DoorColorCode =
  | "snow_white"
  | "light_oak"
  | "natural_teak"
  | "charcoal_gray"
  | "dark_walnut";

export type HingeSide = "right" | "left";
export type SwingDirection = "push" | "pull";
export type FrameOption = "with_frame" | "without_frame";
export type ArchitraveOption = "none" | "one_side" | "both_sides";
export type LockType = "standard" | "privacy" | "special_heavy";

export type CanvasViewMode = "front" | "top" | "section" | "perspective3d";
export type WizardStep = 1 | 2 | 3 | 4;

export type AccordionSectionId =
  | "dimensions"
  | "model"
  | "color"
  | "swing"
  | "frame"
  | "lock"
  | "quantity";

export type CanvasHighlightPart =
  | "none"
  | "width"
  | "height"
  | "wall"
  | "finish"
  | "leaf"
  | "frame"
  | "architraves"
  | "hinges"
  | "lock"
  | "rubber"
  | "glass";

export interface DoorConfiguration {
  leafType?: DoorLeafType;
  openingWidthMm: number;
  openingHeightMm: number;
  wallThicknessMm: number;
  model: DoorModelCode;
  color: DoorColorCode;
  hingeSide: HingeSide;
  swingDirection: SwingDirection;
  frameOption: FrameOption;
  architraveOption: ArchitraveOption;
  lockType: LockType;
}

export interface MeasurementAnnotation {
  id: string;
  axis: "width" | "height" | "note";
  x1Pct: number;
  y1Pct: number;
  x2Pct: number;
  y2Pct: number;
  label: string;
}

export interface AttachmentMeta {
  id: string;
  lineId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  note: string;
  annotations: MeasurementAnnotation[];
  persistedLocallyOnly: boolean;
  addedAt: string;
}

export interface CpqCustomer {
  id: string;
  customerCode?: string;
  name: string;
  mobile: string;
  city: string;
  address: string;
  segment?: "contractor" | "distributor" | "homeowner";
  isSeeded?: boolean;
}

export interface CpqOrderLine {
  /** Temporary draft line ID (never a final factory DR- serial!) */
  lineId: string;
  quantity: number;
  locationNote: string;
  notes: string;
  configuration: DoorConfiguration;
}

export interface CpqPaymentInfo {
  hasPreliminaryDeposit: boolean;
  depositAmountSar: number | null;
  paymentMethod: "bank_transfer" | "pos_mada" | "cash_receipt" | "credit_terms";
  referenceCode: string;
  collectionNote: string;
}

export interface CpqDraft {
  schemaVersion: string;
  /** Published catalog version active when this draft was configured (e.g. CAT-V2, CAT-V3) */
  catalogVersion?: string | null;
  /** Published rules version active when this draft was configured (e.g. RULES-V2, RULES-V3) */
  rulesVersion?: string | null;
  draftId: string;
  roleContext: CpqRoleContext;
  customer: CpqCustomer | null;
  lines: CpqOrderLine[];
  attachments: AttachmentMeta[];
  paymentInfo: CpqPaymentInfo;
  notes: string;
  updatedAt: string;
}

export interface DoorTemplateRecord {
  id: string;
  name: string;
  description?: string | null;
  configuration: DoorConfiguration;
  isDefault: boolean;
  createdAt?: string;
}

export type ValidationSeverity = "blocking" | "warning" | "info";

export interface ValidationMessage {
  id: string;
  code: string;
  severity: ValidationSeverity;
  fieldId: string;
  accordionSection: AccordionSectionId;
  canvasZone?: CanvasHighlightPart;
  titleAr: string;
  reasonAr: string;
  suggestionAr: string;
  /** Optional explicit user-triggered quick fix (never auto-applied silently!) */
  quickFixLabelAr?: string;
  quickFixPatch?: Partial<DoorConfiguration>;
}

export interface GeometryDerived {
  leafCount: 1 | 2;
  openingWidthMm: number;
  openingHeightMm: number;
  wallThicknessMm: number;
  netLeafWidthMm: number;
  /** Net width per individual leaf (equals netLeafWidthMm for single, half minus meeting gap for double) */
  singleLeafWidthMm: number;
  netLeafHeightMm: number;
  frameDeductionWidthMm: number;
  frameDeductionHeightMm: number;
  leafThicknessMm: number;
  architraveWidthMm: number;
  aspectRatio: number;
  isVisualClamped: boolean;
  visualWidthMm: number;
  visualHeightMm: number;
  visualWallMm: number;
}

export interface UnitPriceBreakdown {
  modelBaseHalala: number;
  doubleLeafHalala: number;
  colorDeltaHalala: number;
  frameHalala: number;
  architraveHalala: number;
  lockHalala: number;
  sizeSurchargeHalala: number;
  unitTotalHalala: number;
  lineTotalHalala: number;
  isConditional: boolean;
}

export interface BomItem {
  code: string;
  nameAr: string;
  detailAr: string;
  unitAr: "قطعة" | "متر" | "طقم" | "وحدة";
  qtyPerUnit: number;
  qtyForLine: number;
  canvasPart: CanvasHighlightPart;
}

export interface LineEvaluation {
  lineId: string;
  status: "valid" | "warning" | "blocking";
  blockingCount: number;
  warningCount: number;
  infoCount: number;
  messages: ValidationMessage[];
  geometry: GeometryDerived;
  pricing: UnitPriceBreakdown;
  bom: BomItem[];
}

export interface DraftBomSummaryItem {
  code: string;
  nameAr: string;
  unitAr: "قطعة" | "متر" | "طقم" | "وحدة";
  totalQty: number;
}

export interface DraftEvaluation {
  catalogVersion?: string | null;
  lineEvaluations: Record<string, LineEvaluation>;
  totalLines: number;
  totalUnits: number;
  blockingLinesCount: number;
  totalBlockingCount: number;
  totalWarningCount: number;
  subtotalHalala: number;
  vatHalala: number;
  grandTotalHalala: number;
  isConditionalTotal: boolean;
  bomSummary: DraftBomSummaryItem[];
}

export interface ReadinessCheckResult {
  canProceedToReview: boolean;
  missingItems: Array<{
    step: WizardStep;
    titleAr: string;
    detailAr: string;
    lineId?: string;
    fieldId?: string;
  }>;
}
