import { calculateTieredQuote, resolvePricingTier } from "@/domain/wpc/pricing-engine";
import type { RfqRecord, RfqSubmissionInput } from "@/domain/wpc/types";

/**
 * Clean server-side repository abstraction for SINDEAN RFQs.
 * Uses an in-process store for immediate production-ready API flows and tests,
 * designed with a clean interface ready to bind to PostgreSQL / Prisma in the ERP phase.
 */
const rfqStore: RfqRecord[] = [];
let sequenceCounter = 1041;

export function createRfqRecord(input: RfqSubmissionInput): RfqRecord {
  sequenceCounter += 1;
  const year = new Date().getFullYear();
  const referenceId = `SND-RFQ-${year}-${String(sequenceCounter).padStart(4, "0")}`;

  const totalQty =
    input.cartSnapshot && input.cartSnapshot.length > 0
      ? input.cartSnapshot.reduce((acc, item) => acc + item.quantity, 0)
      : input.estimatedQuantity;

  const tier = resolvePricingTier(totalQty);

  let estimatedTotalSar: number | undefined;
  if (input.doorModelId) {
    try {
      const quote = calculateTieredQuote({
        doorId: input.doorModelId,
        quantity: totalQty,
        coreId: "standard-45",
        dimensionId: "90x210",
        frameId: "wpc-standard",
        includeInstallation: Boolean(input.includeInstallation),
        customerTrack: input.customerTrack,
      });
      estimatedTotalSar = quote.grandTotalSar;
    } catch {
      estimatedTotalSar = undefined;
    }
  }

  const record: RfqRecord = {
    ...input,
    estimatedQuantity: totalQty,
    referenceId,
    createdAt: new Date().toISOString(),
    tierId: tier.id,
    estimatedTotalSar,
    status:
      input.customerTrack === "homeowner"
        ? "received"
        : "assigned_sales_engineer",
  };

  rfqStore.unshift(record);
  if (rfqStore.length > 500) {
    rfqStore.pop();
  }

  return record;
}

export function listRecentRfqs(limit = 20): RfqRecord[] {
  return rfqStore.slice(0, Math.min(limit, 100));
}

export function clearRfqStoreForTests(): void {
  rfqStore.length = 0;
  sequenceCounter = 1041;
}
