-- P0-1: Cross-tenant isolation for CPQ drafts, order submissions and door templates.
-- Adds explicit ownership columns so external (distributor / customer) accounts can only
-- ever read or mutate their own commercial records.

-- AlterTable
ALTER TABLE "ConfiguratorDraft" ADD COLUMN     "ownerAccountId" TEXT,
ADD COLUMN     "ownerUserId" TEXT;

-- AlterTable
ALTER TABLE "DoorTemplate" ADD COLUMN     "ownerAccountId" TEXT,
ADD COLUMN     "ownerUserId" TEXT;

-- AlterTable
ALTER TABLE "OrderSubmission" ADD COLUMN     "ownerAccountId" TEXT,
ADD COLUMN     "ownerUserId" TEXT;

-- CreateIndex
CREATE INDEX "ConfiguratorDraft_ownerAccountId_idx" ON "ConfiguratorDraft"("ownerAccountId");

-- CreateIndex
CREATE INDEX "ConfiguratorDraft_ownerUserId_idx" ON "ConfiguratorDraft"("ownerUserId");

-- CreateIndex
CREATE INDEX "DoorTemplate_ownerAccountId_idx" ON "DoorTemplate"("ownerAccountId");

-- CreateIndex
CREATE INDEX "OrderSubmission_ownerAccountId_idx" ON "OrderSubmission"("ownerAccountId");

-- CreateIndex
CREATE INDEX "OrderSubmission_ownerUserId_idx" ON "OrderSubmission"("ownerUserId");

-- Backfill: CPQ drafts created through the Dealer/Customer Portal (Screen 20) carry a
-- verified owner on PortalOrderDraft. Legacy drafts without a portal origin stay
-- internal-only (NULL owner => never visible to external accounts).
UPDATE "ConfiguratorDraft" AS cd
SET "ownerAccountId" = pod."ownerAccountId",
    "ownerUserId" = pod."createdByUserId"
FROM "PortalOrderDraft" AS pod
WHERE cd."ownerAccountId" IS NULL
  AND (pod."cpqDraftCode" = cd."draftCode" OR pod."draftId" = cd."draftCode");

-- Backfill submissions from their (now owned) source drafts.
UPDATE "OrderSubmission" AS os
SET "ownerAccountId" = cd."ownerAccountId",
    "ownerUserId" = cd."ownerUserId"
FROM "ConfiguratorDraft" AS cd
WHERE os."ownerAccountId" IS NULL
  AND cd."draftCode" = os."draftCode"
  AND cd."ownerAccountId" IS NOT NULL;
