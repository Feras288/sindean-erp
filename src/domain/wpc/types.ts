export type Locale = "ar" | "en";

export type CustomerMode = "b2c" | "b2b";

export type CustomerTrack =
  | "homeowner"
  | "contractor"
  | "developer"
  | "distributor";

export type PricingTierId =
  | "retail"
  | "projects"
  | "contractors"
  | "distributors";

export type DoorCategory =
  | "all"
  | "modern"
  | "classic"
  | "frameless"
  | "projects"
  | "wet-areas";

export type CoreOptionId = "standard-45" | "acoustic-45" | "project-50";
export type DimensionOptionId = "90x210" | "100x220" | "100x240";
export type FrameOptionId = "wpc-standard" | "aluminum-concealed";
export type HandleOptionId =
  | "matte-black-mag"
  | "brushed-bronze-mag"
  | "champagne-gold-mag"
  | "satin-chrome-316";
export type WallThicknessOptionId = "10-14cm" | "15-20cm" | "21-26cm";

export type CatalogSortOption =
  | "featured"
  | "price-asc"
  | "price-desc"
  | "acoustic-desc"
  | "density-desc";

export interface LocalizedText {
  ar: string;
  en: string;
}

export interface FinishSwatch {
  id: string;
  name: LocalizedText;
  hex: string;
  grainHex: string;
  code: string;
}

export interface HandleOption extends ConfigOption<HandleOptionId> {
  hex: string;
  accentHex: string;
  materialCode: string;
}

export interface PricingTier {
  id: PricingTierId;
  minQty: number;
  maxQty: number | null;
  discountRate: number; // e.g., 0.12 for 12%
  installationUnitSar: number;
  name: LocalizedText;
  shortLabel: LocalizedText;
  audience: LocalizedText;
  perks: {
    ar: string[];
    en: string[];
  };
}

export interface DoorTechnicalSpecs {
  thicknessMm: number;
  densityKgM3: number;
  waterAbsorptionPct: number;
  acousticRatingDb: number;
  fireClass: string;
  warrantyYears: number;
  sasoCertified: boolean;
  termiteProof: boolean;
  wallThicknessRangeCm: string;
  cycleTestRating: string;
  thermalConductivity: string;
}

export interface DoorModel {
  id: string;
  sku: string;
  slug: string;
  name: LocalizedText;
  subtitle: LocalizedText;
  description: LocalizedText;
  category: Exclude<DoorCategory, "all">;
  secondaryTags: Exclude<DoorCategory, "all">[];
  badge?: LocalizedText;
  baseRetailPriceSar: number;
  image: string;
  defaultFinishId: string;
  defaultHandleId: HandleOptionId;
  finishes: FinishSwatch[];
  specs: DoorTechnicalSpecs;
  idealFor: LocalizedText;
  recommendedSpaces: {
    ar: string[];
    en: string[];
  };
  engineeringHighlights: {
    ar: string[];
    en: string[];
  };
  featuredRank: number;
}

export interface ConfigOption<T extends string> {
  id: T;
  name: LocalizedText;
  description: LocalizedText;
  priceDeltaSar: number;
  extraLeadDays: number;
  badge?: LocalizedText;
}

export interface QuoteInput {
  doorId: string;
  quantity: number;
  coreId: CoreOptionId;
  dimensionId: DimensionOptionId;
  frameId: FrameOptionId;
  handleId?: HandleOptionId;
  wallThicknessId?: WallThicknessOptionId;
  includeInstallation: boolean;
  customerTrack: CustomerTrack;
}

export interface NextTierUpsell {
  nextTier: PricingTier;
  doorsNeeded: number;
  additionalDiscountPct: number;
  projectedUnitPriceSar: number;
}

export interface LeadTimeEstimate {
  minDays: number;
  maxDays: number;
  productionMode: LocalizedText;
  phasedDeliveryEligible: boolean;
}

export interface QuoteBreakdown {
  doorId: string;
  quantity: number;
  tier: PricingTier;
  retailUnitManufacturingSar: number;
  discountedUnitManufacturingSar: number;
  installationUnitSar: number;
  effectiveUnitPriceSar: number;
  retailSubtotalSar: number;
  manufacturingSubtotalSar: number;
  installationSubtotalSar: number;
  subtotalBeforeVatSar: number;
  totalSavingsSar: number;
  discountPercentage: number;
  vatRate: number;
  vatAmountSar: number;
  grandTotalSar: number;
  leadTime: LeadTimeEstimate;
  nextTierUpsell: NextTierUpsell | null;
}

export interface CartItem {
  itemKey: string;
  doorId: string;
  finishId: string;
  coreId: CoreOptionId;
  dimensionId: DimensionOptionId;
  frameId: FrameOptionId;
  handleId?: HandleOptionId;
  wallThicknessId?: WallThicknessOptionId;
  includeInstallation: boolean;
  quantity: number;
}

export interface CartItemPriced extends CartItem {
  door: DoorModel;
  finish: FinishSwatch;
  retailUnitSar: number;
  effectiveUnitSar: number;
  lineSubtotalSar: number;
  lineSavingsSar: number;
}

export interface CartSummary {
  totalDoors: number;
  appliedTier: PricingTier;
  items: CartItemPriced[];
  subtotalBeforeVatSar: number;
  totalSavingsSar: number;
  vatAmountSar: number;
  grandTotalSar: number;
  nextTierUpsell: {
    nextTier: PricingTier;
    doorsNeeded: number;
    additionalDiscountPct: number;
  } | null;
}

export interface CatalogFilterState {
  query: string;
  category: DoorCategory;
  minAcousticDb: number | null;
  minThicknessMm: number | null;
  finishId: string | null;
  maxRetailPriceSar: number | null;
  targetQuantity: number;
  sortBy: CatalogSortOption;
}

export interface RfqSubmissionInput {
  fullName: string;
  companyName?: string;
  phone: string;
  email: string;
  city: string;
  customerTrack: CustomerTrack;
  estimatedQuantity: number;
  doorModelId?: string;
  notes?: string;
  includeInstallation?: boolean;
  cartSnapshot?: Array<{
    doorId: string;
    quantity: number;
    finishId: string;
    coreId: CoreOptionId;
    dimensionId: DimensionOptionId;
    frameId: FrameOptionId;
    handleId?: HandleOptionId;
    wallThicknessId?: WallThicknessOptionId;
  }>;
}

export interface RfqRecord extends RfqSubmissionInput {
  referenceId: string;
  createdAt: string;
  tierId: PricingTierId;
  estimatedTotalSar?: number;
  status: "received" | "assigned_sales_engineer";
}
