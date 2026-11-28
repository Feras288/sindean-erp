-- Wave 2: Optimistic Concurrency Locking on ProductionBoardDoor + Strict Delivered Location Invariant
-- 1. Add monotonic version column for atomic compare-and-swap transitions on shop-floor scans
ALTER TABLE "ProductionBoardDoor" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

-- 2. Enforce literal Ready vs Delivered invariant: delivered doors MUST NEVER remain in 'ready'
UPDATE "ProductionBoardDoor"
SET "locationKind" = 'delivered',
    "locationStation" = NULL
WHERE "delivered" = true
  AND "locationKind" = 'ready';
