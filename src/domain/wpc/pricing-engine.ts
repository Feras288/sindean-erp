import {
  CORE_OPTIONS,
  DIMENSION_OPTIONS,
  DOOR_CATALOG,
  FRAME_OPTIONS,
  HANDLE_OPTIONS,
  KSA_VAT_RATE,
  PRICING_TIERS,
  WALL_THICKNESS_OPTIONS,
} from "@/data/catalog";
import type {
  CartItem,
  CartItemPriced,
  CartSummary,
  CoreOptionId,
  DimensionOptionId,
  DoorModel,
  FrameOptionId,
  HandleOptionId,
  LeadTimeEstimate,
  NextTierUpsell,
  PricingTier,
  QuoteBreakdown,
  QuoteInput,
  WallThicknessOptionId,
} from "./types";

const toHalala = (sar: number): number => Math.round(sar * 100);
const fromHalala = (halala: number): number => Number((halala / 100).toFixed(2));

export function resolvePricingTier(quantity: number): PricingTier {
  const safeQty = Math.max(1, Math.floor(quantity));
  const matched = PRICING_TIERS.find(
    (tier) =>
      safeQty >= tier.minQty && (tier.maxQty === null || safeQty <= tier.maxQty)
  );
  return matched ?? PRICING_TIERS[0]!;
}

export function getNextPricingTier(currentTier: PricingTier): PricingTier | null {
  const idx = PRICING_TIERS.findIndex((t) => t.id === currentTier.id);
  if (idx === -1 || idx >= PRICING_TIERS.length - 1) return null;
  return PRICING_TIERS[idx + 1] ?? null;
}

export function getDoorById(doorId: string): DoorModel {
  const found = DOOR_CATALOG.find((door) => door.id === doorId);
  if (!found) {
    throw new Error(`Unknown SINDEAN door model ID: ${doorId}`);
  }
  return found;
}

export function getDoorBySlug(slug: string): DoorModel | undefined {
  return DOOR_CATALOG.find((door) => door.slug === slug);
}

export function getManufacturingRetailUnitSar(
  door: DoorModel,
  coreId: CoreOptionId,
  dimensionId: DimensionOptionId,
  frameId: FrameOptionId,
  handleId: HandleOptionId = "matte-black-mag",
  wallThicknessId: WallThicknessOptionId = "10-14cm"
): { retailUnitSar: number; extraLeadDays: number } {
  const core = CORE_OPTIONS.find((c) => c.id === coreId) ?? CORE_OPTIONS[0]!;
  const dimension =
    DIMENSION_OPTIONS.find((d) => d.id === dimensionId) ?? DIMENSION_OPTIONS[0]!;
  const frame = FRAME_OPTIONS.find((f) => f.id === frameId) ?? FRAME_OPTIONS[0]!;
  const handle =
    HANDLE_OPTIONS.find((h) => h.id === handleId) ?? HANDLE_OPTIONS[0]!;
  const wall =
    WALL_THICKNESS_OPTIONS.find((w) => w.id === wallThicknessId) ??
    WALL_THICKNESS_OPTIONS[0]!;

  return {
    retailUnitSar:
      door.baseRetailPriceSar +
      core.priceDeltaSar +
      dimension.priceDeltaSar +
      frame.priceDeltaSar +
      handle.priceDeltaSar +
      wall.priceDeltaSar,
    extraLeadDays:
      core.extraLeadDays +
      dimension.extraLeadDays +
      frame.extraLeadDays +
      handle.extraLeadDays +
      wall.extraLeadDays,
  };
}

export function estimateFactoryLeadTime(
  quantity: number,
  extraLeadDays: number
): LeadTimeEstimate {
  const safeQty = Math.max(1, Math.floor(quantity));

  if (safeQty <= 9) {
    return {
      minDays: 3 + extraLeadDays,
      maxDays: 5 + extraLeadDays,
      productionMode: {
        ar: "تجهيز سريع من خطوط التجميع الفوري (B2C Express)",
        en: "Rapid Assembly Line Dispatch (B2C Express)",
      },
      phasedDeliveryEligible: false,
    };
  }

  if (safeQty <= 49) {
    return {
      minDays: 7 + extraLeadDays,
      maxDays: 10 + extraLeadDays,
      productionMode: {
        ar: "دفعة إنتاج قياسية — خط البثق و CNC بالرياض",
        en: "Standard Batch Run — Riyadh Extrusion & CNC Line",
      },
      phasedDeliveryEligible: false,
    };
  }

  if (safeQty <= 199) {
    return {
      minDays: 12 + extraLeadDays,
      maxDays: 18 + extraLeadDays,
      productionMode: {
        ar: "حجز نافذة إنتاج مخصصة للمقاولين (MES Dedicated Slot)",
        en: "Dedicated Contractor Production Slot (MES Scheduled)",
      },
      phasedDeliveryEligible: true,
    };
  }

  return {
    minDays: 18 + extraLeadDays,
    maxDays: 26 + extraLeadDays,
    productionMode: {
      ar: "أولوية خط إنتاج رئيسي مع توريد مرحلي حسب جاهزية المشروع",
      en: "Priority Mainline Allocation with Phased Site Delivery",
    },
    phasedDeliveryEligible: true,
  };
}

export function getTierUnitPriceForDoor(
  baseRetailPriceSar: number,
  tier: PricingTier
): number {
  const retailHalala = toHalala(baseRetailPriceSar);
  const discountedHalala = Math.round(retailHalala * (1 - tier.discountRate));
  return fromHalala(discountedHalala);
}

export function calculateTieredQuote(input: QuoteInput): QuoteBreakdown {
  const quantity = Math.min(5000, Math.max(1, Math.floor(input.quantity)));
  const door = getDoorById(input.doorId);
  const tier = resolvePricingTier(quantity);
  const { retailUnitSar, extraLeadDays } = getManufacturingRetailUnitSar(
    door,
    input.coreId,
    input.dimensionId,
    input.frameId,
    input.handleId ?? "matte-black-mag",
    input.wallThicknessId ?? "10-14cm"
  );

  const retailUnitHalala = toHalala(retailUnitSar);
  const discountedUnitHalala = Math.round(
    retailUnitHalala * (1 - tier.discountRate)
  );
  const retailInstallHalala = input.includeInstallation
    ? toHalala(PRICING_TIERS[0]!.installationUnitSar)
    : 0;
  const tierInstallHalala = input.includeInstallation
    ? toHalala(tier.installationUnitSar)
    : 0;

  const retailSubtotalHalala =
    (retailUnitHalala + retailInstallHalala) * quantity;
  const manufacturingSubtotalHalala = discountedUnitHalala * quantity;
  const installationSubtotalHalala = tierInstallHalala * quantity;
  const subtotalBeforeVatHalala =
    manufacturingSubtotalHalala + installationSubtotalHalala;
  const totalSavingsHalala = Math.max(
    0,
    retailSubtotalHalala - subtotalBeforeVatHalala
  );

  const vatAmountHalala = Math.round(subtotalBeforeVatHalala * KSA_VAT_RATE);
  const grandTotalHalala = subtotalBeforeVatHalala + vatAmountHalala;

  const nextTier = getNextPricingTier(tier);
  let nextTierUpsell: NextTierUpsell | null = null;
  if (nextTier) {
    const nextUnitHalala = Math.round(
      retailUnitHalala * (1 - nextTier.discountRate)
    );
    const nextInstallHalala = input.includeInstallation
      ? toHalala(nextTier.installationUnitSar)
      : 0;
    nextTierUpsell = {
      nextTier,
      doorsNeeded: Math.max(1, nextTier.minQty - quantity),
      additionalDiscountPct: Math.round(
        (nextTier.discountRate - tier.discountRate) * 100
      ),
      projectedUnitPriceSar: fromHalala(nextUnitHalala + nextInstallHalala),
    };
  }

  return {
    doorId: door.id,
    quantity,
    tier,
    retailUnitManufacturingSar: fromHalala(retailUnitHalala),
    discountedUnitManufacturingSar: fromHalala(discountedUnitHalala),
    installationUnitSar: fromHalala(tierInstallHalala),
    effectiveUnitPriceSar: fromHalala(discountedUnitHalala + tierInstallHalala),
    retailSubtotalSar: fromHalala(retailSubtotalHalala),
    manufacturingSubtotalSar: fromHalala(manufacturingSubtotalHalala),
    installationSubtotalSar: fromHalala(installationSubtotalHalala),
    subtotalBeforeVatSar: fromHalala(subtotalBeforeVatHalala),
    totalSavingsSar: fromHalala(totalSavingsHalala),
    discountPercentage: Math.round(tier.discountRate * 100),
    vatRate: KSA_VAT_RATE,
    vatAmountSar: fromHalala(vatAmountHalala),
    grandTotalSar: fromHalala(grandTotalHalala),
    leadTime: estimateFactoryLeadTime(quantity, extraLeadDays),
    nextTierUpsell,
  };
}

/**
 * Combined B2B/B2C Volume Tier Aggregation:
 * Ordering multiple SINDEAN door models in one project cart automatically
 * aggregates total door count to unlock higher factory volume discounts across all items.
 */
export function calculateCartSummary(items: CartItem[]): CartSummary {
  const validItems = items.filter((item) => item.quantity > 0);
  const totalDoors = validItems.reduce(
    (sum, item) => sum + Math.floor(item.quantity),
    0
  );
  const appliedTier = resolvePricingTier(Math.max(1, totalDoors));
  const retailInstallHalalaBase = toHalala(
    PRICING_TIERS[0]!.installationUnitSar
  );

  let subtotalBeforeVatHalala = 0;
  let totalSavingsHalala = 0;

  const pricedItems: CartItemPriced[] = validItems.map((item) => {
    const qty = Math.max(1, Math.floor(item.quantity));
    const door = getDoorById(item.doorId);
    const finish =
      door.finishes.find((f) => f.id === item.finishId) ?? door.finishes[0]!;
    const { retailUnitSar } = getManufacturingRetailUnitSar(
      door,
      item.coreId,
      item.dimensionId,
      item.frameId,
      item.handleId ?? "matte-black-mag",
      item.wallThicknessId ?? "10-14cm"
    );

    const retailUnitHalala = toHalala(retailUnitSar);
    const discountedUnitHalala = Math.round(
      retailUnitHalala * (1 - appliedTier.discountRate)
    );
    const retailInstallHalala = item.includeInstallation
      ? retailInstallHalalaBase
      : 0;
    const tierInstallHalala = item.includeInstallation
      ? toHalala(appliedTier.installationUnitSar)
      : 0;

    const effectiveUnitHalala = discountedUnitHalala + tierInstallHalala;
    const lineRetailHalala = (retailUnitHalala + retailInstallHalala) * qty;
    const lineSubtotalHalala = effectiveUnitHalala * qty;
    const lineSavingsHalala = Math.max(0, lineRetailHalala - lineSubtotalHalala);

    subtotalBeforeVatHalala += lineSubtotalHalala;
    totalSavingsHalala += lineSavingsHalala;

    return {
      ...item,
      quantity: qty,
      door,
      finish,
      retailUnitSar: fromHalala(retailUnitHalala + retailInstallHalala),
      effectiveUnitSar: fromHalala(effectiveUnitHalala),
      lineSubtotalSar: fromHalala(lineSubtotalHalala),
      lineSavingsSar: fromHalala(lineSavingsHalala),
    };
  });

  const vatAmountHalala = Math.round(subtotalBeforeVatHalala * KSA_VAT_RATE);
  const grandTotalHalala = subtotalBeforeVatHalala + vatAmountHalala;

  const nextTier = getNextPricingTier(appliedTier);
  const nextTierUpsell =
    totalDoors > 0 && nextTier
      ? {
          nextTier,
          doorsNeeded: Math.max(1, nextTier.minQty - totalDoors),
          additionalDiscountPct: Math.round(
            (nextTier.discountRate - appliedTier.discountRate) * 100
          ),
        }
      : null;

  return {
    totalDoors,
    appliedTier,
    items: pricedItems,
    subtotalBeforeVatSar: fromHalala(subtotalBeforeVatHalala),
    totalSavingsSar: fromHalala(totalSavingsHalala),
    vatAmountSar: fromHalala(vatAmountHalala),
    grandTotalSar: fromHalala(grandTotalHalala),
    nextTierUpsell,
  };
}
