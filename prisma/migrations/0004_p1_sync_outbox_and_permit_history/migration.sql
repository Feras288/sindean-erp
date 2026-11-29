-- P1: Transactional outbox for cross-screen projections + delivery permit history.

-- 1. Delivery permits: replace the plain unique(orderCode) — which forced the service to
--    DELETE cancelled permits before re-issuing — with a partial unique index that allows
--    any number of CANCELLED historical permits but at most ONE active permit per order.
DROP INDEX "DeliveryPermitRecord_orderCode_key";

CREATE INDEX "DeliveryPermitRecord_orderCode_idx" ON "DeliveryPermitRecord"("orderCode");

CREATE UNIQUE INDEX "DeliveryPermitRecord_active_orderCode_key"
  ON "DeliveryPermitRecord"("orderCode")
  WHERE "status" <> 'CANCELLED';

-- 2. Transactional outbox
CREATE TABLE "PlatformSyncOutbox" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformSyncOutbox_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlatformSyncOutbox_status_availableAt_idx" ON "PlatformSyncOutbox"("status", "availableAt");

CREATE INDEX "PlatformSyncOutbox_kind_createdAt_idx" ON "PlatformSyncOutbox"("kind", "createdAt");
