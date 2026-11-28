-- CreateEnum
CREATE TYPE "MesStage" AS ENUM ('ORDER_CONFIRMED', 'EXTRUSION', 'CNC_MACHINING', 'LASER_QC', 'PACKAGING', 'DISPATCHED', 'INSTALLED');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('FACTORY_MANAGER', 'PRODUCTION_MANAGER', 'COORDINATOR', 'SALES_REP', 'STATION_WORKER', 'DISTRIBUTOR', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "CommercialOrderStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'IN_REVIEW', 'CORRECTION_REQUIRED', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PRODUCTION', 'READY', 'DELIVERED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FactoryStation" AS ENUM ('CLADDING', 'CUTTING', 'AUTO_LINE', 'FRAMES', 'PACKAGING', 'QUALITY_CHECK');

-- CreateEnum
CREATE TYPE "DoorUnitStatus" AS ENUM ('WAITING_PRODUCTION', 'IN_STATION', 'QUEUED_NEXT', 'ON_HOLD', 'REWORK', 'READY', 'DELIVERED');

-- CreateEnum
CREATE TYPE "WorkOrderStatus" AS ENUM ('DRAFT', 'PLANNED', 'READY_TO_RELEASE', 'RELEASED', 'IN_PROGRESS', 'PRODUCTION_COMPLETE', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WorkOrderHoldStatus" AS ENUM ('NONE', 'PARTIAL', 'FULL');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "organization" TEXT,
    "role" "UserRole" NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginThrottle" (
    "key" TEXT NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginThrottle_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AuthAuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "identifier" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommercialOrder" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "distributorName" TEXT,
    "salesRepName" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "status" "CommercialOrderStatus" NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "totalDoors" INTEGER NOT NULL,
    "subtotalHalala" INTEGER NOT NULL,
    "vatHalala" INTEGER NOT NULL,
    "grandTotalHalala" INTEGER NOT NULL,
    "specsComplete" BOOLEAN NOT NULL DEFAULT true,
    "missingRequirements" TEXT,
    "reviewNotes" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),
    "approvedBy" TEXT,
    "plannedDeliveryDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommercialOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommercialOrderLine" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "modelCode" TEXT NOT NULL,
    "modelNameAr" TEXT NOT NULL,
    "colorNameAr" TEXT NOT NULL,
    "colorCode" TEXT NOT NULL,
    "widthMm" INTEGER NOT NULL,
    "heightMm" INTEGER NOT NULL,
    "thicknessMm" INTEGER NOT NULL DEFAULT 45,
    "accessoriesAr" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPriceHalala" INTEGER NOT NULL,

    CONSTRAINT "CommercialOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoorUnit" (
    "id" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "currentStation" "FactoryStation" NOT NULL,
    "status" "DoorUnitStatus" NOT NULL,
    "holdReason" TEXT,
    "holdSince" TIMESTAMP(3),
    "holdResolutionNote" TEXT,
    "reworkCount" INTEGER NOT NULL DEFAULT 0,
    "plannedDueAt" TIMESTAMP(3) NOT NULL,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoorUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityRecord" (
    "id" TEXT NOT NULL,
    "recordCode" TEXT NOT NULL,
    "doorUnitId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "station" "FactoryStation" NOT NULL,
    "decision" TEXT NOT NULL,
    "defectSummaryAr" TEXT NOT NULL,
    "inspectorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentCollection" (
    "id" TEXT NOT NULL,
    "collectionRef" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "salesRepName" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "amountHalala" INTEGER NOT NULL,
    "vatIncludedHalala" INTEGER NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "confirmedBy" TEXT,
    "receiptReference" TEXT,
    "receiptDate" TIMESTAMP(3),

    CONSTRAINT "PaymentCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryMaterial" (
    "id" TEXT NOT NULL,
    "materialCode" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "currentStock" DOUBLE PRECISION NOT NULL,
    "reorderPoint" DOUBLE PRECISION NOT NULL,
    "unitAr" TEXT NOT NULL,
    "unitEn" TEXT NOT NULL,
    "reorderRequested" BOOLEAN NOT NULL DEFAULT false,
    "reorderRequestedAt" TIMESTAMP(3),
    "reorderQtyRequested" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactoryActivityLog" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "orderCode" TEXT,
    "doorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FactoryActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DashboardPreference" (
    "userId" TEXT NOT NULL,
    "cardOrderJson" JSONB NOT NULL,
    "hiddenCardsJson" JSONB NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'light',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "DoorSeries" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "subtitleAr" TEXT NOT NULL,
    "subtitleEn" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "secondaryTags" TEXT[],
    "badgeAr" TEXT,
    "badgeEn" TEXT,
    "baseRetailPriceHalala" INTEGER NOT NULL,
    "image" TEXT NOT NULL,
    "defaultFinishId" TEXT NOT NULL,
    "defaultHandleId" TEXT NOT NULL,
    "finishesJson" JSONB NOT NULL,
    "specsJson" JSONB NOT NULL,
    "idealForAr" TEXT NOT NULL,
    "idealForEn" TEXT NOT NULL,
    "recommendedSpacesJson" JSONB NOT NULL,
    "engineeringHighlightsJson" JSONB NOT NULL,
    "featuredRank" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoorSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VolumePricingTier" (
    "id" TEXT NOT NULL,
    "minQty" INTEGER NOT NULL,
    "maxQty" INTEGER,
    "discountBps" INTEGER NOT NULL,
    "installationUnitHalala" INTEGER NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "shortLabelAr" TEXT NOT NULL,
    "shortLabelEn" TEXT NOT NULL,
    "audienceAr" TEXT NOT NULL,
    "audienceEn" TEXT NOT NULL,
    "perksJson" JSONB NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VolumePricingTier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RfqRequest" (
    "id" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "companyName" TEXT,
    "phone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "customerTrack" TEXT NOT NULL,
    "estimatedQuantity" INTEGER NOT NULL,
    "doorModelId" TEXT,
    "notes" TEXT,
    "includeInstallation" BOOLEAN NOT NULL DEFAULT false,
    "tierId" TEXT NOT NULL,
    "estimatedTotalHalala" INTEGER,
    "cartSnapshotJson" JSONB,
    "status" TEXT NOT NULL DEFAULT 'received',
    "convertedOrderNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RfqRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManufacturingOrder" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "rfqReferenceId" TEXT,
    "customerName" TEXT NOT NULL,
    "companyName" TEXT,
    "customerTrack" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "projectName" TEXT NOT NULL,
    "doorSeriesId" TEXT NOT NULL,
    "finishCode" TEXT NOT NULL,
    "coreSpec" TEXT NOT NULL,
    "dimensionSpec" TEXT NOT NULL,
    "frameSpec" TEXT NOT NULL,
    "totalDoors" INTEGER NOT NULL,
    "appliedTierId" TEXT NOT NULL,
    "grandTotalHalala" INTEGER NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'standard',
    "targetDeliveryDate" TIMESTAMP(3) NOT NULL,
    "currentStage" "MesStage" NOT NULL DEFAULT 'ORDER_CONFIRMED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManufacturingOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MesBatch" (
    "id" TEXT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "qrSerial" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productionLine" TEXT NOT NULL,
    "roomTag" TEXT NOT NULL,
    "doorCount" INTEGER NOT NULL,
    "currentStage" "MesStage" NOT NULL DEFAULT 'ORDER_CONFIRMED',
    "qcLaserPassed" BOOLEAN NOT NULL DEFAULT false,
    "qcDensityKgM3" INTEGER,
    "qcMoisturePct" DOUBLE PRECISION,
    "warrantyActivatedAt" TIMESTAMP(3),
    "warrantyExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MesBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MesStageEvent" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "stage" "MesStage" NOT NULL,
    "station" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "notesAr" TEXT NOT NULL,
    "notesEn" TEXT NOT NULL,
    "qcMetric" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MesStageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerDirectory" (
    "id" TEXT NOT NULL,
    "customerCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "segment" TEXT NOT NULL DEFAULT 'contractor',
    "isSeeded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerDirectory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoorTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "configJson" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoorTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConfiguratorDraft" (
    "id" TEXT NOT NULL,
    "draftCode" TEXT NOT NULL,
    "schemaVersion" TEXT NOT NULL DEFAULT '1.0.0',
    "roleContext" TEXT NOT NULL DEFAULT 'coordinator',
    "customerId" TEXT,
    "customerSnapshotJson" JSONB,
    "linesJson" JSONB NOT NULL,
    "attachmentsMetaJson" JSONB,
    "paymentInfoJson" JSONB,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfiguratorDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderSubmission" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "draftCode" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "schemaVersion" TEXT NOT NULL DEFAULT '1.0.0',
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "roleContext" TEXT NOT NULL DEFAULT 'distributor',
    "isReferenceDemo" BOOLEAN NOT NULL DEFAULT false,
    "customerName" TEXT NOT NULL,
    "customerMobile" TEXT NOT NULL,
    "customerCity" TEXT NOT NULL,
    "customerAddress" TEXT NOT NULL,
    "distributorName" TEXT,
    "salesRepName" TEXT,
    "totalLines" INTEGER NOT NULL,
    "totalDoors" INTEGER NOT NULL,
    "subtotalHalala" INTEGER NOT NULL,
    "vatHalala" INTEGER NOT NULL,
    "grandTotalHalala" INTEGER NOT NULL,
    "recordedDepositHalala" INTEGER NOT NULL DEFAULT 0,
    "confirmedPaidHalala" INTEGER NOT NULL DEFAULT 0,
    "paymentMethod" TEXT NOT NULL DEFAULT 'none',
    "paymentStatus" TEXT NOT NULL DEFAULT 'NO_DEPOSIT',
    "paymentReference" TEXT,
    "paymentDetailsJson" JSONB,
    "linesSnapshotJson" JSONB NOT NULL,
    "pricingSummaryJson" JSONB NOT NULL,
    "attachmentsMetaJson" JSONB,
    "declarationsJson" JSONB NOT NULL,
    "acknowledgedWarnJson" JSONB,
    "activityLogJson" JSONB NOT NULL,
    "notes" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderWarehouseStock" (
    "id" TEXT NOT NULL,
    "materialCode" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "unitAr" TEXT NOT NULL,
    "onHandQty" DOUBLE PRECISION NOT NULL,
    "reservedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "incomingQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "incomingEta" TEXT,
    "wastePct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderWarehouseStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderCatalogOrder" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "projectName" TEXT NOT NULL,
    "distributorName" TEXT,
    "salesRepName" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "approvalStatus" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "approvedBy" TEXT,
    "unpaidBalanceHalala" INTEGER NOT NULL DEFAULT 0,
    "deliveryHoldReason" TEXT,
    "pendingRevisionCode" TEXT,
    "revisionSummaryAr" TEXT,
    "doorsJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrderCatalogOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrder" (
    "id" TEXT NOT NULL,
    "workOrderNumber" TEXT NOT NULL,
    "commercialOrderCode" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "projectName" TEXT NOT NULL,
    "status" "WorkOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "holdStatus" "WorkOrderHoldStatus" NOT NULL DEFAULT 'NONE',
    "holdReasonSummary" TEXT,
    "plannedStartAt" TIMESTAMP(3) NOT NULL,
    "plannedCompletionAt" TIMESTAMP(3) NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "productionCompletedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "productionManagerName" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL DEFAULT 1,
    "publishedRulesVersion" TEXT,
    "publishedCatalogVersion" TEXT,
    "hasBomSnapshot" BOOLEAN NOT NULL DEFAULT true,
    "routingValid" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderBatch" (
    "id" TEXT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "unitCodesJson" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "plannedStartAt" TIMESTAMP(3) NOT NULL,
    "plannedCompletionAt" TIMESTAMP(3) NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "releasedBy" TEXT,
    "holdStatus" "WorkOrderHoldStatus" NOT NULL DEFAULT 'NONE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkOrderBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderUnit" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "batchCode" TEXT,
    "modelCode" TEXT NOT NULL,
    "colorNameAr" TEXT NOT NULL,
    "colorCode" TEXT NOT NULL,
    "widthMm" INTEGER NOT NULL,
    "heightMm" INTEGER NOT NULL,
    "wallThicknessMm" INTEGER NOT NULL DEFAULT 150,
    "swingAr" TEXT NOT NULL,
    "lockAr" TEXT NOT NULL,
    "frameAr" TEXT NOT NULL,
    "approvedSpecRevision" TEXT NOT NULL DEFAULT 'R01',
    "bomSnapshotId" TEXT NOT NULL,
    "routingSnapshotId" TEXT NOT NULL,
    "releaseStatus" TEXT NOT NULL DEFAULT 'NOT_RELEASED',
    "currentStation" TEXT NOT NULL DEFAULT 'QUEUE',
    "productionState" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "qualityState" TEXT NOT NULL DEFAULT 'PENDING',
    "isHeld" BOOLEAN NOT NULL DEFAULT false,
    "holdReason" TEXT,
    "isRework" BOOLEAN NOT NULL DEFAULT false,
    "reworkReason" TEXT,
    "pendingRevisionImpact" TEXT,
    "readyAt" TIMESTAMP(3),
    "lastEventAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkOrderUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderMaterialRequirement" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "batchCode" TEXT,
    "materialCode" TEXT NOT NULL,
    "materialNameAr" TEXT NOT NULL,
    "unitAr" TEXT NOT NULL,
    "requiredQty" DOUBLE PRECISION NOT NULL,
    "wastePolicyAr" TEXT NOT NULL,
    "reservedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "issuedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "returnedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "WorkOrderMaterialRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderMaterialIssue" (
    "id" TEXT NOT NULL,
    "issueNumber" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "batchCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'APPROVED_FOR_ISSUE',
    "linesJson" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "executedBy" TEXT,
    "executedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkOrderMaterialIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderHoldRecord" (
    "id" TEXT NOT NULL,
    "holdCode" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "affectedDoorCodesJson" JSONB NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL,
    "startedBy" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedBy" TEXT,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "WorkOrderHoldRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderOperationRef" (
    "id" TEXT NOT NULL,
    "operationCode" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "stationCode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "qualityRelated" BOOLEAN NOT NULL DEFAULT false,
    "notesAr" TEXT,

    CONSTRAINT "WorkOrderOperationRef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderEventLog" (
    "id" TEXT NOT NULL,
    "eventCode" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "reasonAr" TEXT,
    "entityRef" TEXT,
    "beforeState" TEXT,
    "afterState" TEXT,
    "correlationId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkOrderEventLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManagedOrder" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "customerName" TEXT NOT NULL,
    "customerMobile" TEXT NOT NULL,
    "customerCity" TEXT NOT NULL,
    "projectName" TEXT,
    "distributorName" TEXT,
    "salesRepId" TEXT,
    "salesRepName" TEXT,
    "totalLines" INTEGER NOT NULL DEFAULT 1,
    "totalDoors" INTEGER NOT NULL DEFAULT 1,
    "doorsJson" JSONB NOT NULL,
    "subtotalHalala" INTEGER NOT NULL,
    "vatHalala" INTEGER NOT NULL,
    "totalHalala" INTEGER NOT NULL,
    "confirmedPaymentsHalala" INTEGER NOT NULL DEFAULT 0,
    "pendingPaymentsHalala" INTEGER NOT NULL DEFAULT 0,
    "paymentDueDate" TIMESTAMP(3),
    "paymentNoteAr" TEXT,
    "orderCreatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveryDate" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityTitleAr" TEXT NOT NULL,
    "lastActivityActor" TEXT NOT NULL,
    "hasQualityIssue" BOOLEAN NOT NULL DEFAULT false,
    "hasRevisionPending" BOOLEAN NOT NULL DEFAULT false,
    "issueSummaryAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagedOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedOrderView" (
    "id" TEXT NOT NULL,
    "viewCode" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "ownerRole" TEXT NOT NULL DEFAULT 'all',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "viewMode" TEXT NOT NULL DEFAULT 'table',
    "filtersJson" JSONB NOT NULL,
    "sortBy" TEXT NOT NULL DEFAULT 'orderCreatedAt',
    "sortDir" TEXT NOT NULL DEFAULT 'desc',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedOrderView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderDetailRecord" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "schemaVersion" TEXT NOT NULL DEFAULT '1.0.0',
    "status" TEXT NOT NULL DEFAULT 'IN_PRODUCTION',
    "customerJson" JSONB NOT NULL,
    "distributorName" TEXT,
    "salesRepId" TEXT,
    "salesRepName" TEXT,
    "plannedDeliveryAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "orderCreatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lifecycleEventsJson" JSONB NOT NULL,
    "linesJson" JSONB NOT NULL,
    "doorUnitsJson" JSONB NOT NULL,
    "approvedSpecJson" JSONB NOT NULL,
    "revisionsJson" JSONB NOT NULL,
    "paymentsJson" JSONB NOT NULL,
    "attachmentsJson" JSONB NOT NULL,
    "documentsJson" JSONB NOT NULL,
    "notificationsJson" JSONB NOT NULL,
    "internalCommentsJson" JSONB NOT NULL,
    "auditEventsJson" JSONB NOT NULL,
    "stockAlertsJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderDetailRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalMaterialStock" (
    "id" TEXT NOT NULL,
    "materialCode" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "unitAr" TEXT NOT NULL,
    "isPieceUnit" BOOLEAN NOT NULL DEFAULT true,
    "wasteRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "physicalStock" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reservedOtherOrders" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApprovalMaterialStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalOrderRecord" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "scenarioTag" TEXT,
    "customerJson" JSONB NOT NULL,
    "distributorName" TEXT,
    "salesRepName" TEXT,
    "assignedCoordinatorName" TEXT,
    "orderCreatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enteredQueueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "plannedDeliveryAt" TIMESTAMP(3),
    "linesJson" JSONB NOT NULL,
    "paymentSummaryJson" JSONB NOT NULL,
    "reviewRecordJson" JSONB,
    "approvalRecordJson" JSONB,
    "approvedSnapshotJson" JSONB,
    "generatedDoorsJson" JSONB,
    "materialAllocationsJson" JSONB,
    "materialIssueOrderJson" JSONB,
    "shortageRecordsJson" JSONB,
    "attachmentsJson" JSONB NOT NULL,
    "auditEventsJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApprovalOrderRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalSystemState" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "lastIssuedDoorSerial" INTEGER NOT NULL DEFAULT 800,
    "requireDepositPolicy" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApprovalSystemState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevisionOrderContext" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "orderStatus" TEXT NOT NULL DEFAULT 'IN_PRODUCTION',
    "customerJson" JSONB NOT NULL,
    "distributorName" TEXT,
    "salesRepName" TEXT,
    "plannedDeliveryAt" TIMESTAMP(3),
    "approvedTotalHalala" INTEGER NOT NULL DEFAULT 0,
    "activeSpecVersion" TEXT NOT NULL DEFAULT 'SPEC-V1',
    "snapshotsJson" JSONB NOT NULL,
    "doorsJson" JSONB NOT NULL,
    "materialStocksJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RevisionOrderContext_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EngineeringRevisionRecord" (
    "id" TEXT NOT NULL,
    "revisionKey" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "revisionCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "changeCategoryAr" TEXT NOT NULL,
    "reasonAr" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdByRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3),
    "evaluatedBy" TEXT,
    "evaluatedAt" TIMESTAMP(3),
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "baseSpecVersion" TEXT NOT NULL,
    "resultingSpecVersion" TEXT,
    "affectedDoorIdsJson" JSONB NOT NULL,
    "beforeConfigsJson" JSONB NOT NULL,
    "proposedConfigsJson" JSONB NOT NULL,
    "doorTreatmentsJson" JSONB NOT NULL,
    "customerAckJson" JSONB NOT NULL,
    "historicalSummaryJson" JSONB,
    "returnOrRejectReasonAr" TEXT,
    "auditEventsJson" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EngineeringRevisionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentPrintLog" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "documentRef" TEXT NOT NULL,
    "specVersion" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "eventKind" TEXT NOT NULL DEFAULT 'PRINT_DIALOG_OPENED',
    "eventLabelAr" TEXT NOT NULL,
    "labelSizeMm" TEXT,
    "printMode" TEXT,
    "selectedDoorCount" INTEGER,
    "copiesPerLabel" INTEGER,
    "notesAr" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentPrintLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentImportedOrder" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "sourceLabel" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "importedBy" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentImportedOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionBoardDoor" (
    "id" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "distributorName" TEXT,
    "salesRepName" TEXT,
    "plannedDeliveryAt" TIMESTAMP(3),
    "modelCode" TEXT NOT NULL,
    "colorCode" TEXT NOT NULL,
    "colorNameAr" TEXT NOT NULL,
    "widthMm" INTEGER NOT NULL,
    "heightMm" INTEGER NOT NULL,
    "wallThicknessMm" INTEGER NOT NULL DEFAULT 150,
    "openingDirectionCode" TEXT NOT NULL DEFAULT 'right_push',
    "openingDirectionAr" TEXT NOT NULL DEFAULT 'يمين دفع',
    "frameSpecAr" TEXT,
    "lockSpecAr" TEXT,
    "roomLocationAr" TEXT,
    "importantNoteAr" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "specVersion" TEXT NOT NULL DEFAULT 'SPEC-V1',
    "locationKind" TEXT NOT NULL,
    "locationStation" TEXT,
    "enteredLocationAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastProgressAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastScanAt" TIMESTAMP(3),
    "isStopped" BOOLEAN NOT NULL DEFAULT false,
    "isRework" BOOLEAN NOT NULL DEFAULT false,
    "qualityStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "delivered" BOOLEAN NOT NULL DEFAULT false,
    "currentOperationJson" JSONB,
    "activeStopJson" JSONB,
    "activeReworkJson" JSONB,
    "eventsJson" JSONB NOT NULL,
    "qualityRecordsJson" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionBoardDoor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionBoardConfig" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "staleThresholdHours" INTEGER NOT NULL DEFAULT 48,
    "referenceDurationsJson" JSONB NOT NULL,
    "stationCapacitiesJson" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionBoardConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StationTerminalEvent" (
    "id" TEXT NOT NULL,
    "eventCode" TEXT NOT NULL,
    "stationCode" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "doorCode" TEXT,
    "orderCode" TEXT,
    "relatedOperationId" TEXT,
    "rawScanPayload" TEXT,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'LIVE_STATION',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StationTerminalEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityInspectionRecord" (
    "id" TEXT NOT NULL,
    "inspectionCode" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "modelCode" TEXT NOT NULL,
    "colorCode" TEXT NOT NULL,
    "colorNameAr" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "inspectionType" TEXT NOT NULL DEFAULT 'INITIAL',
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "inspectorId" TEXT NOT NULL,
    "inspectorName" TEXT NOT NULL,
    "specVersion" TEXT NOT NULL,
    "queueEnteredAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "result" TEXT,
    "checklistJson" JSONB NOT NULL,
    "summaryNoteAr" TEXT,
    "linkedReworkPlanCode" TEXT,
    "source" TEXT NOT NULL DEFAULT 'LIVE_QUALITY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QualityInspectionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityDefectRecord" (
    "id" TEXT NOT NULL,
    "defectCode" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "inspectionCode" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "modelCode" TEXT NOT NULL,
    "colorCode" TEXT NOT NULL,
    "checkType" TEXT NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "reasonDescriptionAr" TEXT NOT NULL,
    "suggestedResponsibleStation" TEXT NOT NULL,
    "responsibleStation" TEXT NOT NULL,
    "attributionOverrideReason" TEXT,
    "suggestedReturnStation" TEXT NOT NULL,
    "returnStation" TEXT NOT NULL,
    "requiresEngineeringRevision" BOOLEAN NOT NULL DEFAULT false,
    "photoMetadataJson" JSONB,
    "notesAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'LIVE_QUALITY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityDefectRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityReworkPlan" (
    "id" TEXT NOT NULL,
    "reworkPlanCode" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "sourceInspectionId" TEXT NOT NULL,
    "sourceInspectionCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "targetStation" TEXT NOT NULL,
    "requiredOperationsJson" JSONB NOT NULL,
    "completedOperationsJson" JSONB NOT NULL,
    "affectedDefectCodesJson" JSONB NOT NULL,
    "responsibleStationsJson" JSONB NOT NULL,
    "reasonAr" TEXT NOT NULL,
    "overrideWarningAccepted" BOOLEAN NOT NULL DEFAULT false,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'LIVE_QUALITY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QualityReworkPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityAuditEvent" (
    "id" TEXT NOT NULL,
    "eventCode" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT,
    "inspectionId" TEXT,
    "inspectionCode" TEXT,
    "reworkPlanCode" TEXT,
    "eventType" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "beforeState" TEXT,
    "afterState" TEXT,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'LIVE_QUALITY',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DelayCenterConfig" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "staleThresholdHours" INTEGER NOT NULL DEFAULT 4,
    "alertCooldownMinutes" INTEGER NOT NULL DEFAULT 30,
    "shiftPolicyMode" TEXT NOT NULL DEFAULT 'CONTINUOUS_24H',
    "overrunSeverityRulesJson" JSONB NOT NULL,
    "staleSeverityRulesJson" JSONB NOT NULL,
    "stationExpectedDurationsJson" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DelayCenterConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DelayScanEvent" (
    "id" TEXT NOT NULL,
    "scanCode" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "stationCode" TEXT,
    "locationLabelAr" TEXT NOT NULL,
    "operatorId" TEXT,
    "operatorName" TEXT NOT NULL,
    "scanType" TEXT NOT NULL,
    "sourceScreen" TEXT NOT NULL DEFAULT '11-station',
    "notesAr" TEXT,
    "scannedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DelayScanEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DelayOverrunIncident" (
    "id" TEXT NOT NULL,
    "incidentCode" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "stationCode" TEXT NOT NULL,
    "operatorName" TEXT,
    "isReworkOperation" BOOLEAN NOT NULL DEFAULT false,
    "expectedDurationMs" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "finalOverrunMs" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "followUpStatus" TEXT NOT NULL DEFAULT 'NEW',
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DelayOverrunIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DelayStaleIncident" (
    "id" TEXT NOT NULL,
    "incidentCode" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "locationKind" TEXT NOT NULL,
    "locationStation" TEXT,
    "locationLabelAr" TEXT NOT NULL,
    "lastScanAt" TIMESTAMP(3),
    "basisKind" TEXT NOT NULL DEFAULT 'ACTUAL_SCAN',
    "thresholdHoursAtCreation" INTEGER NOT NULL DEFAULT 4,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closedReasonAr" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "followUpStatus" TEXT NOT NULL DEFAULT 'NEW',
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DelayStaleIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DelayFollowUpAlert" (
    "id" TEXT NOT NULL,
    "alertCode" TEXT NOT NULL,
    "incidentCode" TEXT,
    "incidentKind" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "targetStationCode" TEXT,
    "targetRecipientLabelAr" TEXT NOT NULL,
    "recipientAvailable" BOOLEAN NOT NULL DEFAULT true,
    "messageAr" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdByRole" TEXT NOT NULL,
    "deliveryMode" TEXT NOT NULL DEFAULT 'SIMULATED_PROTOTYPE',
    "status" TEXT NOT NULL DEFAULT 'SIMULATED_SENT',
    "cooldownOverrideConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'LIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DelayFollowUpAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DelayFollowUpNote" (
    "id" TEXT NOT NULL,
    "noteCode" TEXT NOT NULL,
    "incidentCode" TEXT,
    "incidentKind" TEXT NOT NULL,
    "doorCode" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "categoryCode" TEXT NOT NULL,
    "categoryLabelAr" TEXT NOT NULL,
    "textAr" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorRole" TEXT NOT NULL,
    "followUpStatusAfter" TEXT,
    "source" TEXT NOT NULL DEFAULT 'LIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DelayFollowUpNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DelayAuditEvent" (
    "id" TEXT NOT NULL,
    "eventCode" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "doorCode" TEXT,
    "orderCode" TEXT,
    "incidentCode" TEXT,
    "titleAr" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'LIVE',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DelayAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryCatalogItem" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "legacyAliasCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "nameAr" TEXT NOT NULL,
    "descriptionAr" TEXT,
    "category" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "unitKind" TEXT NOT NULL DEFAULT 'PIECE',
    "decimalPrecision" INTEGER NOT NULL DEFAULT 0,
    "openingBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reorderPoint" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "targetStockLevel" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "wasteRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "incomingQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "incomingEtaAr" TEXT,
    "storageLocation" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDecorativeFilm" BOOLEAN NOT NULL DEFAULT false,
    "finishCode" TEXT,
    "finishSku" TEXT,
    "finishTypeAr" TEXT,
    "visualPattern" TEXT,
    "customerAvailabilityThreshold" DOUBLE PRECISION,
    "customerVisibilityEnabled" BOOLEAN NOT NULL DEFAULT true,
    "incompatibleModels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "incompatibilityNoteAr" TEXT,
    "sqftPerDoorRef" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryCatalogItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryStockMovement" (
    "id" TEXT NOT NULL,
    "movementId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "materialId" TEXT NOT NULL,
    "movementType" TEXT NOT NULL,
    "signedDelta" DOUBLE PRECISION NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "previousBalance" DOUBLE PRECISION NOT NULL,
    "resultingBalance" DOUBLE PRECISION NOT NULL,
    "orderId" TEXT,
    "documentId" TEXT,
    "supplierName" TEXT,
    "relatedMovementId" TEXT,
    "legacyLabelAr" TEXT,
    "legacyInterpretation" TEXT,
    "reasonAr" TEXT NOT NULL,
    "notesAr" TEXT,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryStockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryReservationEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "reservationId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "signedReservationDelta" DOUBLE PRECISION NOT NULL,
    "shortageDelta" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "relatedApprovalId" TEXT,
    "relatedRevisionId" TEXT,
    "relatedIssueOrderId" TEXT,
    "relatedMovementId" TEXT,
    "reasonAr" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryReservationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryIssueOrder" (
    "id" TEXT NOT NULL,
    "issueOrderId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "specVersion" TEXT NOT NULL DEFAULT 'SPEC-V1',
    "responsibleAr" TEXT NOT NULL,
    "notesAr" TEXT,
    "isCancelled" BOOLEAN NOT NULL DEFAULT false,
    "cancelReasonAr" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "itemsJson" JSONB NOT NULL,
    "relatedMovementIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryIssueOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryStocktakeAdjustment" (
    "id" TEXT NOT NULL,
    "adjustmentId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "materialId" TEXT NOT NULL,
    "recordedQuantity" DOUBLE PRECISION NOT NULL,
    "countedQuantity" DOUBLE PRECISION NOT NULL,
    "difference" DOUBLE PRECISION NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "reasonAr" TEXT NOT NULL,
    "notesAr" TEXT,
    "hadReservationConflict" BOOLEAN NOT NULL DEFAULT false,
    "conflictResolutionAr" TEXT,
    "relatedMovementId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryStocktakeAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "beforeValueAr" TEXT,
    "afterValueAr" TEXT,
    "reasonAr" TEXT NOT NULL,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventorySystemConfig" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "unavailableFilmDisplayMode" TEXT NOT NULL DEFAULT 'SHOW_UNAVAILABLE_BADGE',
    "allowPartialAllocationOnShortage" BOOLEAN NOT NULL DEFAULT true,
    "allowAdminNegativeAvailableOverride" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventorySystemConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceBillingParty" (
    "id" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "partyType" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "mobile" TEXT,
    "whatsappVerified" BOOLEAN NOT NULL DEFAULT false,
    "contactStatus" TEXT NOT NULL DEFAULT 'MISSING',
    "city" TEXT,
    "email" TEXT,
    "paymentResponsibilityAr" TEXT NOT NULL,
    "notesAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceBillingParty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceOrderAccount" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "customerPartyId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "distributorPartyId" TEXT,
    "distributorName" TEXT,
    "billingPartyId" TEXT NOT NULL,
    "billingPartyType" TEXT NOT NULL,
    "salesRepId" TEXT,
    "salesRepName" TEXT,
    "orderStatus" TEXT NOT NULL DEFAULT 'IN_PRODUCTION',
    "approvedRevisionCode" TEXT NOT NULL DEFAULT 'R01',
    "baseTotalHalala" INTEGER NOT NULL,
    "approvedRevisionDeltaHalala" INTEGER NOT NULL DEFAULT 0,
    "approvedTotalHalala" INTEGER NOT NULL,
    "vatRateBps" INTEGER NOT NULL DEFAULT 1500,
    "paymentTermsAr" TEXT NOT NULL,
    "downPaymentRequiredHalala" INTEGER NOT NULL DEFAULT 0,
    "requireConfirmedDownPayment" BOOLEAN NOT NULL DEFAULT false,
    "totalDoors" INTEGER NOT NULL DEFAULT 0,
    "readyDoors" INTEGER NOT NULL DEFAULT 0,
    "allDoorsReady" BOOLEAN NOT NULL DEFAULT false,
    "allQcPassed" BOOLEAN NOT NULL DEFAULT false,
    "hasOperationalHold" BOOLEAN NOT NULL DEFAULT false,
    "operationalHoldReasonAr" TEXT,
    "readyCompletedAt" TIMESTAMP(3),
    "paymentScheduleJson" JSONB NOT NULL,
    "revisionAdjustmentsJson" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceOrderAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancePaymentRecord" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "orderCode" TEXT NOT NULL,
    "payerPartyId" TEXT NOT NULL,
    "payerName" TEXT NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "recordedByRole" TEXT NOT NULL,
    "salesRepId" TEXT,
    "salesRepName" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'SAR',
    "method" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "confirmedBy" TEXT,
    "confirmedByRole" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "confirmationReference" TEXT,
    "verificationAcknowledged" BOOLEAN NOT NULL DEFAULT false,
    "rejectedBy" TEXT,
    "rejectedByRole" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReasonCode" TEXT,
    "rejectionReasonAr" TEXT,
    "rejectionNotesAr" TEXT,
    "cancelledBy" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancellationReasonAr" TEXT,
    "receiptMetadataJson" JSONB,
    "notesAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancePaymentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancePaymentAllocation" (
    "id" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "createdBy" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancePaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancePaymentAdjustment" (
    "id" TEXT NOT NULL,
    "adjustmentId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "originalPaymentId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "adjustmentType" TEXT NOT NULL,
    "signedAmountMinor" INTEGER NOT NULL,
    "targetOrderCode" TEXT,
    "reasonAr" TEXT NOT NULL,
    "notesAr" TEXT,
    "approvedBy" TEXT NOT NULL,
    "approvedByRole" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancePaymentAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceCollectionReminder" (
    "id" TEXT NOT NULL,
    "reminderId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "recipientPartyId" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "recipientPhone" TEXT,
    "channel" TEXT NOT NULL DEFAULT 'WHATSAPP',
    "messageAr" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdByRole" TEXT NOT NULL,
    "whatsappOpenedAt" TIMESTAMP(3),
    "actionStatus" TEXT NOT NULL DEFAULT 'DRAFT',
    "repeatConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceCollectionReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "paymentId" TEXT,
    "orderCode" TEXT,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "previousState" TEXT,
    "nextState" TEXT,
    "reasonAr" TEXT NOT NULL,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSystemConfig" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "requireFullPaymentBeforeDelivery" BOOLEAN NOT NULL DEFAULT true,
    "defaultDownPaymentPct" INTEGER NOT NULL DEFAULT 40,
    "reminderCooldownHours" INTEGER NOT NULL DEFAULT 24,
    "autoConfirmFactoryCash" BOOLEAN NOT NULL DEFAULT false,
    "demoModeNoExternalSend" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceSystemConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryFleetDriver" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "vehiclePlate" TEXT NOT NULL,
    "vehicleModelAr" TEXT NOT NULL,
    "capacityDoors" INTEGER NOT NULL DEFAULT 24,
    "regionAr" TEXT NOT NULL DEFAULT 'الرياض',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryFleetDriver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryPermitRecord" (
    "id" TEXT NOT NULL,
    "permitCode" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "orderCode" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "distributorName" TEXT,
    "billingPartyName" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "siteAddress" TEXT NOT NULL,
    "recipientContactName" TEXT NOT NULL,
    "recipientMobile" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PERMIT_ISSUED',
    "totalDoors" INTEGER NOT NULL,
    "doorCodesJson" JSONB NOT NULL,
    "scannedDoorCodesJson" JSONB NOT NULL,
    "approvedTotalHalala" INTEGER NOT NULL,
    "confirmedPaidHalalaSnapshot" INTEGER NOT NULL,
    "unpaidBalanceHalalaSnapshot" INTEGER NOT NULL DEFAULT 0,
    "issuedBy" TEXT NOT NULL,
    "issuedByRole" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shipmentCode" TEXT,
    "driverId" TEXT,
    "driverName" TEXT,
    "vehiclePlate" TEXT,
    "scheduledDispatchAt" TIMESTAMP(3),
    "dispatchedBy" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "etaAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "handoverRecipientName" TEXT,
    "handoverRecipientIdLast4" TEXT,
    "handoverRecipientMobile" TEXT,
    "handoverSignatureName" TEXT,
    "handoverConditionOk" BOOLEAN NOT NULL DEFAULT true,
    "handoverNotesAr" TEXT,
    "podPhotoMetadataJson" JSONB,
    "warrantyActivatedAt" TIMESTAMP(3),
    "exceptionReasonCode" TEXT,
    "exceptionNotesAr" TEXT,
    "exceptionReportedAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryPermitRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "permitCode" TEXT,
    "orderCode" TEXT NOT NULL,
    "doorCode" TEXT,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "previousState" TEXT,
    "nextState" TEXT,
    "reasonAr" TEXT NOT NULL,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogStudioState" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "currentPublishedVersion" TEXT NOT NULL DEFAULT 'CAT-V2',
    "activeDraftCode" TEXT NOT NULL DEFAULT 'DRAFT-CAT-V3',
    "publishedSnapshotJson" JSONB NOT NULL,
    "draftSnapshotJson" JSONB NOT NULL,
    "draftUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "draftUpdatedBy" TEXT NOT NULL DEFAULT 'م. عبدالكريم السديري',
    "lastPublishIdempotencyKey" TEXT,
    "approvedOrderSnapshotsJson" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogStudioState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogStudioVersion" (
    "id" TEXT NOT NULL,
    "versionCode" TEXT NOT NULL,
    "previousVersionCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "summaryAr" TEXT NOT NULL,
    "changedItemsCount" INTEGER NOT NULL DEFAULT 0,
    "diffSummaryJson" JSONB NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "publishedBy" TEXT NOT NULL,
    "publishedByRole" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotencyKey" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',

    CONSTRAINT "CatalogStudioVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogStudioAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityCode" TEXT NOT NULL,
    "changeType" TEXT NOT NULL,
    "oldValueAr" TEXT,
    "newValueAr" TEXT,
    "reasonAr" TEXT,
    "versionOrDraftRef" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogStudioAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RulesStudioState" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "currentPublishedVersion" TEXT NOT NULL DEFAULT 'RULES-V2',
    "activeDraftCode" TEXT NOT NULL DEFAULT 'RULES-V3-DRAFT',
    "draftRevision" INTEGER NOT NULL DEFAULT 1,
    "publishedSnapshotJson" JSONB NOT NULL,
    "draftSnapshotJson" JSONB NOT NULL,
    "testCasesJson" JSONB NOT NULL,
    "lastTestRunJson" JSONB,
    "testRunHistoryJson" JSONB NOT NULL,
    "approvedOrderSnapshotsJson" JSONB NOT NULL,
    "historicalOperationsJson" JSONB NOT NULL,
    "draftUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "draftUpdatedBy" TEXT NOT NULL DEFAULT 'م. عبدالكريم السديري',
    "lastPublishIdempotencyKey" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RulesStudioState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RulesStudioVersion" (
    "id" TEXT NOT NULL,
    "versionCode" TEXT NOT NULL,
    "previousVersionCode" TEXT,
    "linkedCatalogVersion" TEXT NOT NULL DEFAULT 'CAT-V2',
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "summaryAr" TEXT NOT NULL,
    "changedItemsCount" INTEGER NOT NULL DEFAULT 0,
    "diffSummaryJson" JSONB NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "validationSummaryJson" JSONB NOT NULL,
    "testRunReferenceJson" JSONB,
    "publishedBy" TEXT NOT NULL,
    "publishedByRole" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotencyKey" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',

    CONSTRAINT "RulesStudioVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RulesStudioAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityCode" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "previousValueAr" TEXT,
    "nextValueAr" TEXT,
    "reasonAr" TEXT,
    "versionOrDraftRef" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RulesStudioAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IamUser" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "normalizedMobile" TEXT NOT NULL,
    "email" TEXT,
    "roleId" TEXT NOT NULL,
    "accountType" TEXT NOT NULL DEFAULT 'INTERNAL',
    "status" TEXT NOT NULL DEFAULT 'pending_activation',
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "tempPasswordHash" TEXT,
    "tempPasswordIssuedAt" TIMESTAMP(3),
    "assignedStationId" TEXT,
    "assignedStationCode" TEXT,
    "linkedCustomerId" TEXT,
    "linkedDistributorId" TEXT,
    "salesScopeId" TEXT,
    "notesAr" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "lastRoleChangeAt" TIMESTAMP(3),
    "lastPasswordResetAt" TIMESTAMP(3),
    "activatedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "disabledAt" TIMESTAMP(3),
    "disabledBy" TEXT,
    "disabledReasonCode" TEXT,
    "disabledReasonAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IamUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IamUserSession" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userRecordId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceLabelAr" TEXT NOT NULL,
    "clientSummaryAr" TEXT NOT NULL,
    "ipHint" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" TEXT,
    "revocationReasonAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',

    CONSTRAINT "IamUserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IamUserBinding" (
    "id" TEXT NOT NULL,
    "bindingId" TEXT NOT NULL,
    "userRecordId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "bindingType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityCode" TEXT NOT NULL,
    "entityNameAr" TEXT NOT NULL,
    "activeFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activeUntil" TIMESTAMP(3),
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "assignedBy" TEXT NOT NULL,
    "changeReasonAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',

    CONSTRAINT "IamUserBinding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IamPasswordResetEvent" (
    "id" TEXT NOT NULL,
    "resetId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "userRecordId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "requestedByName" TEXT NOT NULL,
    "requestedByRole" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending_change',
    "reasonAr" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'SEEDED',

    CONSTRAINT "IamPasswordResetEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IamAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "targetUserRecordId" TEXT,
    "targetUserId" TEXT NOT NULL,
    "targetUserName" TEXT NOT NULL,
    "targetUserRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "previousValueAr" TEXT,
    "nextValueAr" TEXT,
    "reasonAr" TEXT,
    "sessionRef" TEXT,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IamAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommsBusinessEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "subEventType" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "orderCode" TEXT,
    "doorCode" TEXT,
    "revisionCode" TEXT,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECORDED',
    "isSimulated" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommsBusinessEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommsUserNotification" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "eventRecordId" TEXT,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "recipientRole" TEXT NOT NULL,
    "linkedDistributorId" TEXT,
    "linkedCustomerId" TEXT,
    "salesScopeId" TEXT,
    "stationScopeCode" TEXT,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'normal',
    "titleAr" TEXT NOT NULL,
    "messageAr" TEXT NOT NULL,
    "orderCode" TEXT,
    "doorCode" TEXT,
    "revisionCode" TEXT,
    "sourceLabelAr" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "actionLabelAr" TEXT NOT NULL,
    "actionTarget" TEXT NOT NULL,
    "requiresAction" BOOLEAN NOT NULL DEFAULT true,
    "actionState" TEXT NOT NULL DEFAULT 'OPEN',
    "isSimulated" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommsUserNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommsWhatsappTemplate" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "templateCode" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "revisionSubEvent" TEXT,
    "descriptionAr" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'ar',
    "recipientType" TEXT NOT NULL DEFAULT 'CUSTOMER',
    "internalHeaderAr" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "activeVersionId" TEXT,
    "draftBody" TEXT NOT NULL,
    "draftUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "draftUpdatedBy" TEXT NOT NULL,
    "isDirtyDraft" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommsWhatsappTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommsTemplateVersion" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "templateRecordId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "variablesJson" JSONB NOT NULL,
    "validationStatus" TEXT NOT NULL DEFAULT 'VALID',
    "validationSummaryJson" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdByRole" TEXT NOT NULL,
    "changeNoteAr" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'SEEDED',

    CONSTRAINT "CommsTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommsMessageAttempt" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "idempotencyLogicalKey" TEXT NOT NULL,
    "eventRecordId" TEXT,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "templateRecordId" TEXT,
    "templateId" TEXT NOT NULL,
    "templateCode" TEXT NOT NULL,
    "templateNameAr" TEXT NOT NULL,
    "templateVersionId" TEXT NOT NULL,
    "recipientRef" TEXT NOT NULL,
    "recipientNameAr" TEXT NOT NULL,
    "recipientMaskedContact" TEXT NOT NULL,
    "recipientType" TEXT NOT NULL,
    "linkedDistributorId" TEXT,
    "linkedCustomerId" TEXT,
    "orderCode" TEXT NOT NULL,
    "renderedMessage" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'WHATSAPP_SIMULATION',
    "mode" TEXT NOT NULL DEFAULT 'SIMULATION',
    "status" TEXT NOT NULL DEFAULT 'MOCK_SENT',
    "failureReasonCode" TEXT,
    "failureReasonAr" TEXT,
    "resultSourceAr" TEXT NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "initiatedByName" TEXT NOT NULL,
    "initiatedByRole" TEXT NOT NULL,
    "previousAttemptId" TEXT,
    "retryReasonAr" TEXT,
    "isHistoricalExample" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommsMessageAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommsNotificationPolicy" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "internalEnabled" BOOLEAN NOT NULL DEFAULT true,
    "internalTargetRolesJson" JSONB NOT NULL,
    "whatsappEnabled" BOOLEAN NOT NULL DEFAULT false,
    "whatsappTemplateId" TEXT,
    "defaultRecipientType" TEXT NOT NULL DEFAULT 'CUSTOMER',
    "requireHumanReview" BOOLEAN NOT NULL DEFAULT true,
    "isSensitive" BOOLEAN NOT NULL DEFAULT false,
    "duplicatePolicy" TEXT NOT NULL DEFAULT 'BLOCK_EXACT',
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommsNotificationPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommsAuditEvent" (
    "id" TEXT NOT NULL,
    "auditId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "templateCode" TEXT,
    "versionId" TEXT,
    "orderCode" TEXT,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "previousValueAr" TEXT,
    "nextValueAr" TEXT,
    "detailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommsAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalOrderRecord" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "customerPartyId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "distributorPartyId" TEXT,
    "distributorName" TEXT,
    "billingPartyId" TEXT NOT NULL,
    "billingPartyType" TEXT NOT NULL,
    "salesRepName" TEXT,
    "projectName" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "orderStatus" TEXT NOT NULL,
    "specVersion" TEXT NOT NULL DEFAULT 'SPEC-V1 / R01',
    "revisionsJson" JSONB,
    "orderCreatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expectedReadyAt" TIMESTAMP(3),
    "expectedDeliveryAt" TIMESTAMP(3),
    "confirmedDeliveryAt" TIMESTAMP(3),
    "latestEventAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedTotalMinor" INTEGER NOT NULL DEFAULT 0,
    "confirmedPaidMinor" INTEGER NOT NULL DEFAULT 0,
    "pendingPaidMinor" INTEGER NOT NULL DEFAULT 0,
    "currentlyDueMinor" INTEGER NOT NULL DEFAULT 0,
    "paymentTermsAr" TEXT,
    "doorUnitsJson" JSONB NOT NULL,
    "timelineEventsJson" JSONB NOT NULL,
    "correctionDetailsJson" JSONB,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalOrderRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalOrderDraft" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "cpqDraftCode" TEXT,
    "ownerAccountId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "projectHint" TEXT,
    "configurationJson" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalOrderDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalSavedTemplate" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "ownerAccountId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "descriptionAr" TEXT,
    "configurationSnapshotJson" JSONB NOT NULL,
    "historicallyUsedInOrder" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalSavedTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalPaymentRecord" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "orderCode" TEXT NOT NULL,
    "payerAccountId" TEXT NOT NULL,
    "payerName" TEXT NOT NULL,
    "submittedByUserId" TEXT NOT NULL,
    "submittedByName" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "confirmedAt" TIMESTAMP(3),
    "confirmedBy" TEXT,
    "confirmationReference" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReasonAr" TEXT,
    "receiptMetadataJson" JSONB,
    "notesAr" TEXT,
    "linkedFinancePaymentId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalPaymentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalSupportTicket" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "ownerAccountId" TEXT NOT NULL,
    "submittedByUserId" TEXT NOT NULL,
    "submittedByName" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "contactPhone" TEXT,
    "attachmentsJson" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalSupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalSupportMessage" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "ticketRecordId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorType" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isSimulatedStaffReply" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortalSupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalNotification" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "ownerAccountId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "orderCode" TEXT,
    "ticketId" TEXT,
    "paymentId" TEXT,
    "titleAr" TEXT NOT NULL,
    "messageAr" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "actionLabelAr" TEXT NOT NULL,
    "actionTarget" TEXT NOT NULL,
    "requiresAction" BOOLEAN NOT NULL DEFAULT false,
    "actionCompleted" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "isSimulated" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortalNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalDemoOverride" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "finishOverridesJson" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalDemoOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalUserPreference" (
    "userId" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'light',
    "compactView" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalUserPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PublicTrackingLink" (
    "id" TEXT NOT NULL,
    "trackingLinkId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "scenarioKey" TEXT,
    "allowedScope" TEXT NOT NULL DEFAULT 'PUBLIC_ORDER_TRACKING',
    "isDemoLink" BOOLEAN NOT NULL DEFAULT false,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedBy" TEXT NOT NULL DEFAULT 'SYSTEM',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" TEXT,
    "revokeReasonAr" TEXT,
    "lastAccessedAt" TIMESTAMP(3),
    "accessCount" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicTrackingLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicTrackingOrderSnapshot" (
    "id" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "rawCustomerName" TEXT NOT NULL,
    "overallLifecycleState" TEXT NOT NULL,
    "stationVisibilityPolicy" TEXT NOT NULL DEFAULT 'SHOW_ALLOWED_STATIONS',
    "reconcileWithProductionBoard" BOOLEAN NOT NULL DEFAULT false,
    "expectedReadyAt" TIMESTAMP(3),
    "expectedReadyConfidence" TEXT NOT NULL DEFAULT 'ESTIMATED',
    "expectedDeliveryAt" TIMESTAMP(3),
    "expectedDeliveryConfidence" TEXT NOT NULL DEFAULT 'UNAVAILABLE',
    "lastPublicUpdateAt" TIMESTAMP(3),
    "stageTimestampsJson" JSONB NOT NULL,
    "specialNoticeAr" TEXT,
    "doorUnitsJson" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicTrackingOrderSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicTrackingConfig" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "factoryDisplayNameAr" TEXT NOT NULL DEFAULT 'مصنع سنديان لأبواب WPC',
    "factorySubtitleAr" TEXT NOT NULL DEFAULT 'تابع مراحل طلب أبوابك من الاعتماد حتى التسليم.',
    "factoryWhatsAppNumber" TEXT,
    "factoryWhatsAppMode" TEXT NOT NULL DEFAULT 'UNCONFIGURED',
    "defaultTokenTtlDays" INTEGER NOT NULL DEFAULT 30,
    "rateLimitMaxPerMinute" INTEGER NOT NULL DEFAULT 60,
    "unifyInvalidAndExpiredErrors" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicTrackingConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicTrackingRateLimit" (
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "windowStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "blockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicTrackingRateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AnalyticsParty" (
    "id" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "partyType" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "city" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsParty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsOrderRecord" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "distributorId" TEXT,
    "distributorName" TEXT,
    "salesRepresentativeId" TEXT,
    "salesRepresentativeName" TEXT,
    "city" TEXT NOT NULL DEFAULT 'الرياض',
    "status" TEXT NOT NULL,
    "specVersion" TEXT NOT NULL DEFAULT 'SPEC-V1',
    "createdAtEvent" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "readyAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "baseApprovedTotalMinor" INTEGER NOT NULL DEFAULT 0,
    "approvedRevisionDeltaMinor" INTEGER NOT NULL DEFAULT 0,
    "approvedTotalMinor" INTEGER NOT NULL DEFAULT 0,
    "vatRateBps" INTEGER NOT NULL DEFAULT 1500,
    "confirmedPaidMinor" INTEGER NOT NULL DEFAULT 0,
    "pendingPaidMinor" INTEGER NOT NULL DEFAULT 0,
    "doorCount" INTEGER NOT NULL DEFAULT 0,
    "hasRework" BOOLEAN NOT NULL DEFAULT false,
    "hasMaterialShortageNote" BOOLEAN NOT NULL DEFAULT false,
    "revisionsJson" JSONB NOT NULL,
    "doorsJson" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsOrderRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsStationOperation" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "doorId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "stationId" TEXT NOT NULL,
    "operatorName" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "activeDurationMs" INTEGER NOT NULL,
    "pausedDurationMs" INTEGER NOT NULL DEFAULT 0,
    "queueDurationMs" INTEGER NOT NULL DEFAULT 0,
    "expectedDurationMs" INTEGER NOT NULL,
    "isRework" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsStationOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsQualityInspection" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "doorId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "finishId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "inspectedAt" TIMESTAMP(3) NOT NULL,
    "result" TEXT NOT NULL,
    "rejectionReasonIdsJson" JSONB NOT NULL,
    "responsibleStationId" TEXT,
    "reworkStartStationId" TEXT,
    "passedAfterRework" BOOLEAN NOT NULL DEFAULT false,
    "inspectorName" TEXT,
    "notesAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsQualityInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsMaterialMovement" (
    "id" TEXT NOT NULL,
    "movementId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "materialCode" TEXT NOT NULL,
    "materialNameAr" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "movementType" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "orderId" TEXT,
    "reasonAr" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsMaterialMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsMaterialConsumption" (
    "id" TEXT NOT NULL,
    "consumptionId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "materialCode" TEXT NOT NULL,
    "materialNameAr" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "doorId" TEXT,
    "bomStandardQuantity" DOUBLE PRECISION NOT NULL,
    "bomStandardWasteRate" DOUBLE PRECISION NOT NULL,
    "actualUsedQuantity" DOUBLE PRECISION NOT NULL,
    "measuredWasteQuantity" DOUBLE PRECISION,
    "hasMeasuredWaste" BOOLEAN NOT NULL DEFAULT false,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsMaterialConsumption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "summaryAr" TEXT NOT NULL,
    "detailsJson" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CentralAuditActorProfile" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "currentRoleKey" TEXT NOT NULL,
    "currentRoleLabelAr" TEXT NOT NULL,
    "currentStationCode" TEXT,
    "currentStationAr" TEXT,
    "accountStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
    "disabledAt" TIMESTAMP(3),
    "disabledReasonAr" TEXT,
    "recordOrigin" TEXT NOT NULL DEFAULT 'SEEDED',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CentralAuditActorProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CentralAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sequenceNo" SERIAL NOT NULL,
    "eventType" TEXT NOT NULL,
    "eventCategory" TEXT NOT NULL,
    "operationGroup" TEXT NOT NULL,
    "eventStatus" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorDisplayNameSnapshot" TEXT NOT NULL,
    "actorRoleSnapshot" TEXT NOT NULL,
    "actorRoleLabelArSnapshot" TEXT NOT NULL,
    "actorScopeSnapshot" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityDisplayLabel" TEXT NOT NULL,
    "relatedOrderId" TEXT,
    "operation" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "reason" TEXT,
    "sourceModule" TEXT NOT NULL,
    "sourceEventId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "correlationId" TEXT,
    "causationEventId" TEXT,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "changesJson" JSONB,
    "metadataJson" JSONB,
    "hasFullSnapshot" BOOLEAN NOT NULL DEFAULT false,
    "isSimulation" BOOLEAN NOT NULL DEFAULT false,
    "isSecuritySensitive" BOOLEAN NOT NULL DEFAULT false,
    "schemaVersion" TEXT NOT NULL DEFAULT '23.1.0',
    "recordOrigin" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CentralAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowDefinition" (
    "id" TEXT NOT NULL,
    "workflowDefinitionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "stagesJson" JSONB NOT NULL,
    "transitionRulesJson" JSONB NOT NULL,
    "exceptionPathsJson" JSONB NOT NULL,
    "notesAr" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkflowDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowInstance" (
    "id" TEXT NOT NULL,
    "workflowInstanceId" TEXT NOT NULL,
    "workflowDefinitionId" TEXT NOT NULL,
    "workflowDefinitionVersion" TEXT NOT NULL,
    "commercialOrderId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "distributorName" TEXT,
    "salesRepName" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT 'الرياض',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "overallStatus" TEXT NOT NULL,
    "currentMajorStage" TEXT NOT NULL,
    "specVersion" TEXT NOT NULL DEFAULT 'SPEC-V1 / R01',
    "totalDoors" INTEGER NOT NULL DEFAULT 0,
    "readyDoors" INTEGER NOT NULL DEFAULT 0,
    "inProductionDoors" INTEGER NOT NULL DEFAULT 0,
    "inQualityDoors" INTEGER NOT NULL DEFAULT 0,
    "reworkDoors" INTEGER NOT NULL DEFAULT 0,
    "heldDoors" INTEGER NOT NULL DEFAULT 0,
    "workOrderIdsJson" JSONB NOT NULL,
    "doorBreakdownJson" JSONB NOT NULL,
    "financialSnapshotJson" JSONB NOT NULL,
    "revisionSnapshotJson" JSONB,
    "materialSnapshotJson" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "latestEventAt" TIMESTAMP(3) NOT NULL,
    "latestEventSummaryAr" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkflowInstance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowStageInstance" (
    "id" TEXT NOT NULL,
    "stageInstanceId" TEXT NOT NULL,
    "workflowInstanceId" TEXT NOT NULL,
    "stageCode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "responsibleRole" TEXT NOT NULL,
    "substageSummaryAr" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'SEEDED',

    CONSTRAINT "WorkflowStageInstance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowTask" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "workflowInstanceId" TEXT NOT NULL,
    "commercialOrderId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "taskType" TEXT NOT NULL,
    "departmentCode" TEXT NOT NULL,
    "requiredPermission" TEXT NOT NULL,
    "requiredStationCode" TEXT,
    "assignedRole" TEXT NOT NULL,
    "assignedUserId" TEXT,
    "assignedUserName" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "status" TEXT NOT NULL DEFAULT 'READY',
    "waitingReasonAr" TEXT,
    "actionLabelAr" TEXT NOT NULL,
    "actionScreenCode" TEXT NOT NULL,
    "actionHref" TEXT NOT NULL,
    "coordinationNotesJson" JSONB NOT NULL,
    "slaTargetHours" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "dueAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "isSimulated" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkflowTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowDependency" (
    "id" TEXT NOT NULL,
    "dependencyId" TEXT NOT NULL,
    "workflowInstanceId" TEXT NOT NULL,
    "predecessorTaskId" TEXT NOT NULL,
    "successorTaskId" TEXT NOT NULL,
    "dependencyType" TEXT NOT NULL,
    "conditionAr" TEXT NOT NULL,
    "isBlocking" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowDependency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowBlocker" (
    "id" TEXT NOT NULL,
    "blockerId" TEXT NOT NULL,
    "workflowInstanceId" TEXT NOT NULL,
    "commercialOrderId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "affectedEntityType" TEXT NOT NULL,
    "affectedEntityId" TEXT NOT NULL,
    "affectedUnitsSummaryAr" TEXT NOT NULL,
    "affectedTaskIdsJson" JSONB NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'HIGH',
    "titleAr" TEXT NOT NULL,
    "reasonAr" TEXT NOT NULL,
    "detectedByRuleAr" TEXT NOT NULL,
    "proposedActionAr" TEXT NOT NULL,
    "targetScreenCode" TEXT NOT NULL,
    "targetHref" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolutionNoteAr" TEXT,
    "sourceEventId" TEXT,
    "responsibleRole" TEXT NOT NULL,
    "responsibleUserId" TEXT,
    "responsibleUserName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkflowBlocker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sequenceNo" SERIAL NOT NULL,
    "workflowInstanceId" TEXT NOT NULL,
    "commercialOrderId" TEXT NOT NULL,
    "taskId" TEXT,
    "eventType" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorNameSnapshot" TEXT NOT NULL,
    "actorRoleSnapshot" TEXT NOT NULL,
    "actorRoleLabelAr" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "previousState" TEXT,
    "nextState" TEXT,
    "reasonAr" TEXT,
    "sourceModule" TEXT NOT NULL,
    "sourceEventId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "correlationId" TEXT,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "isSimulation" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactorySystemSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "schemaVersion" TEXT NOT NULL DEFAULT '24.1.0',
    "factoryNameAr" TEXT NOT NULL DEFAULT 'مصنع سنديان لأبواب WPC',
    "factoryNameEn" TEXT NOT NULL DEFAULT 'SINDEAN WPC DOORS FACTORY',
    "cityAr" TEXT NOT NULL DEFAULT 'الرياض',
    "industrialZoneAr" TEXT NOT NULL DEFAULT 'المدينة الصناعية الثانية — الرياض',
    "countryAr" TEXT NOT NULL DEFAULT 'المملكة العربية السعودية',
    "commercialRegHintAr" TEXT NOT NULL DEFAULT 'سجل صناعي مرجعي — مصنع سنديان (الرياض)',
    "vatRegistrationHint" TEXT NOT NULL DEFAULT '310000000000003 (مرجعي تجريبي)',
    "officialPhone" TEXT NOT NULL DEFAULT '+966112650000',
    "officialEmail" TEXT NOT NULL DEFAULT 'operations@sindean.sa',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Riyadh',
    "currencyCode" TEXT NOT NULL DEFAULT 'SAR',
    "currencySymbolAr" TEXT NOT NULL DEFAULT 'ر.س',
    "defaultVatRateBps" INTEGER NOT NULL DEFAULT 1500,
    "warrantyYears" INTEGER NOT NULL DEFAULT 15,
    "environmentLabelAr" TEXT NOT NULL DEFAULT 'بيئة تشغيل مصنع سنديان الموحدة — الرياض',
    "workingCalendarJson" JSONB NOT NULL,
    "printSettingsJson" JSONB NOT NULL,
    "operationalSlaJson" JSONB NOT NULL,
    "sessionTimeoutMinutes" INTEGER NOT NULL DEFAULT 480,
    "requireReasonForCriticalChanges" BOOLEAN NOT NULL DEFAULT true,
    "enforceDoubleConfirmForReset" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedBy" TEXT NOT NULL DEFAULT 'م. عبدالكريم السديري',
    "updatedBy" TEXT NOT NULL DEFAULT 'م. عبدالكريم السديري',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FactorySystemSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactorySettingsSnapshot" (
    "id" TEXT NOT NULL,
    "snapshotCode" TEXT NOT NULL,
    "titleAr" TEXT NOT NULL,
    "notesAr" TEXT,
    "triggerType" TEXT NOT NULL DEFAULT 'MANUAL_BACKUP',
    "schemaVersion" TEXT NOT NULL DEFAULT '24.1.0',
    "payloadJson" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdByRole" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FactorySettingsSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactorySettingsAuditEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sectionCode" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "actorRoleLabelAr" TEXT NOT NULL,
    "summaryAr" TEXT NOT NULL,
    "reasonAr" TEXT NOT NULL,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "syncedTargetsJson" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'SEEDED',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FactorySettingsAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX "AuthAuditLog_createdAt_idx" ON "AuthAuditLog"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "AuthAuditLog_identifier_idx" ON "AuthAuditLog"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "CommercialOrder_orderCode_key" ON "CommercialOrder"("orderCode");

-- CreateIndex
CREATE INDEX "CommercialOrder_status_idx" ON "CommercialOrder"("status");

-- CreateIndex
CREATE INDEX "CommercialOrder_createdAt_idx" ON "CommercialOrder"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "CommercialOrderLine_orderId_idx" ON "CommercialOrderLine"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "DoorUnit_doorCode_key" ON "DoorUnit"("doorCode");

-- CreateIndex
CREATE INDEX "DoorUnit_orderId_idx" ON "DoorUnit"("orderId");

-- CreateIndex
CREATE INDEX "DoorUnit_currentStation_status_idx" ON "DoorUnit"("currentStation", "status");

-- CreateIndex
CREATE UNIQUE INDEX "QualityRecord_recordCode_key" ON "QualityRecord"("recordCode");

-- CreateIndex
CREATE INDEX "QualityRecord_decision_createdAt_idx" ON "QualityRecord"("decision", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentCollection_collectionRef_key" ON "PaymentCollection"("collectionRef");

-- CreateIndex
CREATE INDEX "PaymentCollection_status_idx" ON "PaymentCollection"("status");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryMaterial_materialCode_key" ON "InventoryMaterial"("materialCode");

-- CreateIndex
CREATE INDEX "FactoryActivityLog_createdAt_idx" ON "FactoryActivityLog"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DoorSeries_sku_key" ON "DoorSeries"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "DoorSeries_slug_key" ON "DoorSeries"("slug");

-- CreateIndex
CREATE INDEX "DoorSeries_category_idx" ON "DoorSeries"("category");

-- CreateIndex
CREATE INDEX "DoorSeries_featuredRank_idx" ON "DoorSeries"("featuredRank");

-- CreateIndex
CREATE INDEX "VolumePricingTier_sortOrder_idx" ON "VolumePricingTier"("sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "RfqRequest_referenceId_key" ON "RfqRequest"("referenceId");

-- CreateIndex
CREATE INDEX "RfqRequest_createdAt_idx" ON "RfqRequest"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "RfqRequest_status_idx" ON "RfqRequest"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ManufacturingOrder_orderNumber_key" ON "ManufacturingOrder"("orderNumber");

-- CreateIndex
CREATE INDEX "ManufacturingOrder_currentStage_idx" ON "ManufacturingOrder"("currentStage");

-- CreateIndex
CREATE INDEX "ManufacturingOrder_createdAt_idx" ON "ManufacturingOrder"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "MesBatch_batchCode_key" ON "MesBatch"("batchCode");

-- CreateIndex
CREATE UNIQUE INDEX "MesBatch_qrSerial_key" ON "MesBatch"("qrSerial");

-- CreateIndex
CREATE INDEX "MesBatch_orderId_idx" ON "MesBatch"("orderId");

-- CreateIndex
CREATE INDEX "MesBatch_currentStage_idx" ON "MesBatch"("currentStage");

-- CreateIndex
CREATE INDEX "MesStageEvent_batchId_recordedAt_idx" ON "MesStageEvent"("batchId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerDirectory_customerCode_key" ON "CustomerDirectory"("customerCode");

-- CreateIndex
CREATE INDEX "CustomerDirectory_name_idx" ON "CustomerDirectory"("name");

-- CreateIndex
CREATE INDEX "CustomerDirectory_mobile_idx" ON "CustomerDirectory"("mobile");

-- CreateIndex
CREATE INDEX "DoorTemplate_isDefault_createdAt_idx" ON "DoorTemplate"("isDefault", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ConfiguratorDraft_draftCode_key" ON "ConfiguratorDraft"("draftCode");

-- CreateIndex
CREATE INDEX "ConfiguratorDraft_updatedAt_idx" ON "ConfiguratorDraft"("updatedAt" DESC);

-- CreateIndex
CREATE INDEX "ConfiguratorDraft_status_idx" ON "ConfiguratorDraft"("status");

-- CreateIndex
CREATE UNIQUE INDEX "OrderSubmission_orderCode_key" ON "OrderSubmission"("orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "OrderSubmission_idempotencyKey_key" ON "OrderSubmission"("idempotencyKey");

-- CreateIndex
CREATE INDEX "OrderSubmission_draftCode_idx" ON "OrderSubmission"("draftCode");

-- CreateIndex
CREATE INDEX "OrderSubmission_submittedAt_idx" ON "OrderSubmission"("submittedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderWarehouseStock_materialCode_key" ON "WorkOrderWarehouseStock"("materialCode");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderCatalogOrder_orderCode_key" ON "WorkOrderCatalogOrder"("orderCode");

-- CreateIndex
CREATE INDEX "WorkOrderCatalogOrder_approvalStatus_idx" ON "WorkOrderCatalogOrder"("approvalStatus");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrder_workOrderNumber_key" ON "WorkOrder"("workOrderNumber");

-- CreateIndex
CREATE INDEX "WorkOrder_commercialOrderCode_idx" ON "WorkOrder"("commercialOrderCode");

-- CreateIndex
CREATE INDEX "WorkOrder_status_idx" ON "WorkOrder"("status");

-- CreateIndex
CREATE INDEX "WorkOrder_createdAt_idx" ON "WorkOrder"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderBatch_batchCode_key" ON "WorkOrderBatch"("batchCode");

-- CreateIndex
CREATE INDEX "WorkOrderBatch_workOrderId_idx" ON "WorkOrderBatch"("workOrderId");

-- CreateIndex
CREATE INDEX "WorkOrderUnit_doorCode_idx" ON "WorkOrderUnit"("doorCode");

-- CreateIndex
CREATE INDEX "WorkOrderUnit_workOrderId_idx" ON "WorkOrderUnit"("workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderUnit_workOrderId_doorCode_key" ON "WorkOrderUnit"("workOrderId", "doorCode");

-- CreateIndex
CREATE INDEX "WorkOrderMaterialRequirement_workOrderId_idx" ON "WorkOrderMaterialRequirement"("workOrderId");

-- CreateIndex
CREATE INDEX "WorkOrderMaterialRequirement_materialCode_idx" ON "WorkOrderMaterialRequirement"("materialCode");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderMaterialIssue_issueNumber_key" ON "WorkOrderMaterialIssue"("issueNumber");

-- CreateIndex
CREATE INDEX "WorkOrderMaterialIssue_workOrderId_idx" ON "WorkOrderMaterialIssue"("workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderHoldRecord_holdCode_key" ON "WorkOrderHoldRecord"("holdCode");

-- CreateIndex
CREATE INDEX "WorkOrderHoldRecord_workOrderId_idx" ON "WorkOrderHoldRecord"("workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderOperationRef_operationCode_key" ON "WorkOrderOperationRef"("operationCode");

-- CreateIndex
CREATE INDEX "WorkOrderOperationRef_workOrderId_idx" ON "WorkOrderOperationRef"("workOrderId");

-- CreateIndex
CREATE INDEX "WorkOrderOperationRef_doorCode_idx" ON "WorkOrderOperationRef"("doorCode");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderEventLog_eventCode_key" ON "WorkOrderEventLog"("eventCode");

-- CreateIndex
CREATE INDEX "WorkOrderEventLog_workOrderId_occurredAt_idx" ON "WorkOrderEventLog"("workOrderId", "occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ManagedOrder_orderCode_key" ON "ManagedOrder"("orderCode");

-- CreateIndex
CREATE INDEX "ManagedOrder_status_idx" ON "ManagedOrder"("status");

-- CreateIndex
CREATE INDEX "ManagedOrder_salesRepId_idx" ON "ManagedOrder"("salesRepId");

-- CreateIndex
CREATE INDEX "ManagedOrder_deliveryDate_idx" ON "ManagedOrder"("deliveryDate");

-- CreateIndex
CREATE INDEX "ManagedOrder_orderCreatedAt_idx" ON "ManagedOrder"("orderCreatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "SavedOrderView_viewCode_key" ON "SavedOrderView"("viewCode");

-- CreateIndex
CREATE INDEX "SavedOrderView_isDefault_createdAt_idx" ON "SavedOrderView"("isDefault", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderDetailRecord_orderCode_key" ON "OrderDetailRecord"("orderCode");

-- CreateIndex
CREATE INDEX "OrderDetailRecord_status_idx" ON "OrderDetailRecord"("status");

-- CreateIndex
CREATE INDEX "OrderDetailRecord_salesRepId_idx" ON "OrderDetailRecord"("salesRepId");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalMaterialStock_materialCode_key" ON "ApprovalMaterialStock"("materialCode");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalOrderRecord_orderCode_key" ON "ApprovalOrderRecord"("orderCode");

-- CreateIndex
CREATE INDEX "ApprovalOrderRecord_status_idx" ON "ApprovalOrderRecord"("status");

-- CreateIndex
CREATE INDEX "ApprovalOrderRecord_enteredQueueAt_idx" ON "ApprovalOrderRecord"("enteredQueueAt");

-- CreateIndex
CREATE UNIQUE INDEX "RevisionOrderContext_orderCode_key" ON "RevisionOrderContext"("orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "EngineeringRevisionRecord_revisionKey_key" ON "EngineeringRevisionRecord"("revisionKey");

-- CreateIndex
CREATE INDEX "EngineeringRevisionRecord_orderCode_createdAt_idx" ON "EngineeringRevisionRecord"("orderCode", "createdAt");

-- CreateIndex
CREATE INDEX "DocumentPrintLog_orderCode_occurredAt_idx" ON "DocumentPrintLog"("orderCode", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "DocumentPrintLog_occurredAt_idx" ON "DocumentPrintLog"("occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentImportedOrder_orderCode_key" ON "DocumentImportedOrder"("orderCode");

-- CreateIndex
CREATE INDEX "DocumentImportedOrder_importedAt_idx" ON "DocumentImportedOrder"("importedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ProductionBoardDoor_doorCode_key" ON "ProductionBoardDoor"("doorCode");

-- CreateIndex
CREATE INDEX "ProductionBoardDoor_orderCode_idx" ON "ProductionBoardDoor"("orderCode");

-- CreateIndex
CREATE INDEX "ProductionBoardDoor_locationKind_locationStation_idx" ON "ProductionBoardDoor"("locationKind", "locationStation");

-- CreateIndex
CREATE INDEX "ProductionBoardDoor_isStopped_isRework_idx" ON "ProductionBoardDoor"("isStopped", "isRework");

-- CreateIndex
CREATE UNIQUE INDEX "StationTerminalEvent_eventCode_key" ON "StationTerminalEvent"("eventCode");

-- CreateIndex
CREATE INDEX "StationTerminalEvent_stationCode_occurredAt_idx" ON "StationTerminalEvent"("stationCode", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "StationTerminalEvent_doorCode_idx" ON "StationTerminalEvent"("doorCode");

-- CreateIndex
CREATE UNIQUE INDEX "QualityInspectionRecord_inspectionCode_key" ON "QualityInspectionRecord"("inspectionCode");

-- CreateIndex
CREATE INDEX "QualityInspectionRecord_doorCode_attemptNumber_idx" ON "QualityInspectionRecord"("doorCode", "attemptNumber");

-- CreateIndex
CREATE INDEX "QualityInspectionRecord_orderCode_idx" ON "QualityInspectionRecord"("orderCode");

-- CreateIndex
CREATE INDEX "QualityInspectionRecord_status_idx" ON "QualityInspectionRecord"("status");

-- CreateIndex
CREATE INDEX "QualityInspectionRecord_completedAt_idx" ON "QualityInspectionRecord"("completedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "QualityDefectRecord_defectCode_key" ON "QualityDefectRecord"("defectCode");

-- CreateIndex
CREATE INDEX "QualityDefectRecord_doorCode_idx" ON "QualityDefectRecord"("doorCode");

-- CreateIndex
CREATE INDEX "QualityDefectRecord_reasonCode_idx" ON "QualityDefectRecord"("reasonCode");

-- CreateIndex
CREATE INDEX "QualityDefectRecord_responsibleStation_idx" ON "QualityDefectRecord"("responsibleStation");

-- CreateIndex
CREATE INDEX "QualityDefectRecord_createdAt_idx" ON "QualityDefectRecord"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "QualityReworkPlan_reworkPlanCode_key" ON "QualityReworkPlan"("reworkPlanCode");

-- CreateIndex
CREATE INDEX "QualityReworkPlan_doorCode_idx" ON "QualityReworkPlan"("doorCode");

-- CreateIndex
CREATE INDEX "QualityReworkPlan_targetStation_idx" ON "QualityReworkPlan"("targetStation");

-- CreateIndex
CREATE INDEX "QualityReworkPlan_status_idx" ON "QualityReworkPlan"("status");

-- CreateIndex
CREATE INDEX "QualityReworkPlan_createdAt_idx" ON "QualityReworkPlan"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "QualityAuditEvent_eventCode_key" ON "QualityAuditEvent"("eventCode");

-- CreateIndex
CREATE INDEX "QualityAuditEvent_doorCode_occurredAt_idx" ON "QualityAuditEvent"("doorCode", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "QualityAuditEvent_occurredAt_idx" ON "QualityAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DelayScanEvent_scanCode_key" ON "DelayScanEvent"("scanCode");

-- CreateIndex
CREATE INDEX "DelayScanEvent_doorCode_scannedAt_idx" ON "DelayScanEvent"("doorCode", "scannedAt" DESC);

-- CreateIndex
CREATE INDEX "DelayScanEvent_scannedAt_idx" ON "DelayScanEvent"("scannedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DelayOverrunIncident_incidentCode_key" ON "DelayOverrunIncident"("incidentCode");

-- CreateIndex
CREATE UNIQUE INDEX "DelayOverrunIncident_operationId_key" ON "DelayOverrunIncident"("operationId");

-- CreateIndex
CREATE INDEX "DelayOverrunIncident_stationCode_startedAt_idx" ON "DelayOverrunIncident"("stationCode", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "DelayOverrunIncident_doorCode_status_idx" ON "DelayOverrunIncident"("doorCode", "status");

-- CreateIndex
CREATE INDEX "DelayOverrunIncident_status_idx" ON "DelayOverrunIncident"("status");

-- CreateIndex
CREATE UNIQUE INDEX "DelayStaleIncident_incidentCode_key" ON "DelayStaleIncident"("incidentCode");

-- CreateIndex
CREATE INDEX "DelayStaleIncident_doorCode_status_idx" ON "DelayStaleIncident"("doorCode", "status");

-- CreateIndex
CREATE INDEX "DelayStaleIncident_status_idx" ON "DelayStaleIncident"("status");

-- CreateIndex
CREATE UNIQUE INDEX "DelayFollowUpAlert_alertCode_key" ON "DelayFollowUpAlert"("alertCode");

-- CreateIndex
CREATE INDEX "DelayFollowUpAlert_doorCode_createdAt_idx" ON "DelayFollowUpAlert"("doorCode", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "DelayFollowUpAlert_incidentCode_idx" ON "DelayFollowUpAlert"("incidentCode");

-- CreateIndex
CREATE UNIQUE INDEX "DelayFollowUpNote_noteCode_key" ON "DelayFollowUpNote"("noteCode");

-- CreateIndex
CREATE INDEX "DelayFollowUpNote_doorCode_createdAt_idx" ON "DelayFollowUpNote"("doorCode", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DelayAuditEvent_eventCode_key" ON "DelayAuditEvent"("eventCode");

-- CreateIndex
CREATE INDEX "DelayAuditEvent_occurredAt_idx" ON "DelayAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "DelayAuditEvent_doorCode_idx" ON "DelayAuditEvent"("doorCode");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryCatalogItem_materialId_key" ON "InventoryCatalogItem"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryCatalogItem_code_key" ON "InventoryCatalogItem"("code");

-- CreateIndex
CREATE INDEX "InventoryCatalogItem_category_idx" ON "InventoryCatalogItem"("category");

-- CreateIndex
CREATE INDEX "InventoryCatalogItem_isDecorativeFilm_idx" ON "InventoryCatalogItem"("isDecorativeFilm");

-- CreateIndex
CREATE INDEX "InventoryCatalogItem_isActive_idx" ON "InventoryCatalogItem"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryStockMovement_movementId_key" ON "InventoryStockMovement"("movementId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryStockMovement_idempotencyKey_key" ON "InventoryStockMovement"("idempotencyKey");

-- CreateIndex
CREATE INDEX "InventoryStockMovement_materialId_createdAt_idx" ON "InventoryStockMovement"("materialId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "InventoryStockMovement_orderId_idx" ON "InventoryStockMovement"("orderId");

-- CreateIndex
CREATE INDEX "InventoryStockMovement_createdAt_idx" ON "InventoryStockMovement"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "InventoryReservationEvent_eventId_key" ON "InventoryReservationEvent"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryReservationEvent_idempotencyKey_key" ON "InventoryReservationEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "InventoryReservationEvent_materialId_createdAt_idx" ON "InventoryReservationEvent"("materialId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "InventoryReservationEvent_orderId_idx" ON "InventoryReservationEvent"("orderId");

-- CreateIndex
CREATE INDEX "InventoryReservationEvent_reservationId_idx" ON "InventoryReservationEvent"("reservationId");

-- CreateIndex
CREATE INDEX "InventoryReservationEvent_createdAt_idx" ON "InventoryReservationEvent"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "InventoryIssueOrder_issueOrderId_key" ON "InventoryIssueOrder"("issueOrderId");

-- CreateIndex
CREATE INDEX "InventoryIssueOrder_orderId_idx" ON "InventoryIssueOrder"("orderId");

-- CreateIndex
CREATE INDEX "InventoryIssueOrder_createdAt_idx" ON "InventoryIssueOrder"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "InventoryStocktakeAdjustment_adjustmentId_key" ON "InventoryStocktakeAdjustment"("adjustmentId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryStocktakeAdjustment_idempotencyKey_key" ON "InventoryStocktakeAdjustment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "InventoryStocktakeAdjustment_materialId_createdAt_idx" ON "InventoryStocktakeAdjustment"("materialId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "InventoryAuditEvent_eventId_key" ON "InventoryAuditEvent"("eventId");

-- CreateIndex
CREATE INDEX "InventoryAuditEvent_occurredAt_idx" ON "InventoryAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "InventoryAuditEvent_entityId_idx" ON "InventoryAuditEvent"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceBillingParty_partyId_key" ON "FinanceBillingParty"("partyId");

-- CreateIndex
CREATE INDEX "FinanceBillingParty_partyType_idx" ON "FinanceBillingParty"("partyType");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceOrderAccount_orderCode_key" ON "FinanceOrderAccount"("orderCode");

-- CreateIndex
CREATE INDEX "FinanceOrderAccount_billingPartyId_idx" ON "FinanceOrderAccount"("billingPartyId");

-- CreateIndex
CREATE INDEX "FinanceOrderAccount_salesRepId_idx" ON "FinanceOrderAccount"("salesRepId");

-- CreateIndex
CREATE INDEX "FinanceOrderAccount_allDoorsReady_idx" ON "FinanceOrderAccount"("allDoorsReady");

-- CreateIndex
CREATE UNIQUE INDEX "FinancePaymentRecord_paymentId_key" ON "FinancePaymentRecord"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancePaymentRecord_idempotencyKey_key" ON "FinancePaymentRecord"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinancePaymentRecord_orderCode_idx" ON "FinancePaymentRecord"("orderCode");

-- CreateIndex
CREATE INDEX "FinancePaymentRecord_verificationStatus_idx" ON "FinancePaymentRecord"("verificationStatus");

-- CreateIndex
CREATE INDEX "FinancePaymentRecord_salesRepId_idx" ON "FinancePaymentRecord"("salesRepId");

-- CreateIndex
CREATE INDEX "FinancePaymentRecord_confirmedAt_idx" ON "FinancePaymentRecord"("confirmedAt" DESC);

-- CreateIndex
CREATE INDEX "FinancePaymentRecord_recordedAt_idx" ON "FinancePaymentRecord"("recordedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "FinancePaymentAllocation_allocationId_key" ON "FinancePaymentAllocation"("allocationId");

-- CreateIndex
CREATE INDEX "FinancePaymentAllocation_paymentId_idx" ON "FinancePaymentAllocation"("paymentId");

-- CreateIndex
CREATE INDEX "FinancePaymentAllocation_orderCode_idx" ON "FinancePaymentAllocation"("orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "FinancePaymentAdjustment_adjustmentId_key" ON "FinancePaymentAdjustment"("adjustmentId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancePaymentAdjustment_idempotencyKey_key" ON "FinancePaymentAdjustment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinancePaymentAdjustment_originalPaymentId_idx" ON "FinancePaymentAdjustment"("originalPaymentId");

-- CreateIndex
CREATE INDEX "FinancePaymentAdjustment_orderCode_idx" ON "FinancePaymentAdjustment"("orderCode");

-- CreateIndex
CREATE INDEX "FinancePaymentAdjustment_createdAt_idx" ON "FinancePaymentAdjustment"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "FinanceCollectionReminder_reminderId_key" ON "FinanceCollectionReminder"("reminderId");

-- CreateIndex
CREATE INDEX "FinanceCollectionReminder_orderCode_createdAt_idx" ON "FinanceCollectionReminder"("orderCode", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "FinanceCollectionReminder_recipientPartyId_idx" ON "FinanceCollectionReminder"("recipientPartyId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceAuditEvent_eventId_key" ON "FinanceAuditEvent"("eventId");

-- CreateIndex
CREATE INDEX "FinanceAuditEvent_occurredAt_idx" ON "FinanceAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "FinanceAuditEvent_paymentId_idx" ON "FinanceAuditEvent"("paymentId");

-- CreateIndex
CREATE INDEX "FinanceAuditEvent_orderCode_idx" ON "FinanceAuditEvent"("orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryFleetDriver_driverId_key" ON "DeliveryFleetDriver"("driverId");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryPermitRecord_permitCode_key" ON "DeliveryPermitRecord"("permitCode");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryPermitRecord_idempotencyKey_key" ON "DeliveryPermitRecord"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryPermitRecord_orderCode_key" ON "DeliveryPermitRecord"("orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryPermitRecord_shipmentCode_key" ON "DeliveryPermitRecord"("shipmentCode");

-- CreateIndex
CREATE INDEX "DeliveryPermitRecord_status_idx" ON "DeliveryPermitRecord"("status");

-- CreateIndex
CREATE INDEX "DeliveryPermitRecord_driverId_idx" ON "DeliveryPermitRecord"("driverId");

-- CreateIndex
CREATE INDEX "DeliveryPermitRecord_issuedAt_idx" ON "DeliveryPermitRecord"("issuedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryAuditEvent_eventId_key" ON "DeliveryAuditEvent"("eventId");

-- CreateIndex
CREATE INDEX "DeliveryAuditEvent_occurredAt_idx" ON "DeliveryAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "DeliveryAuditEvent_permitCode_idx" ON "DeliveryAuditEvent"("permitCode");

-- CreateIndex
CREATE INDEX "DeliveryAuditEvent_orderCode_idx" ON "DeliveryAuditEvent"("orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogStudioVersion_versionCode_key" ON "CatalogStudioVersion"("versionCode");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogStudioVersion_idempotencyKey_key" ON "CatalogStudioVersion"("idempotencyKey");

-- CreateIndex
CREATE INDEX "CatalogStudioVersion_publishedAt_idx" ON "CatalogStudioVersion"("publishedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogStudioAuditEvent_eventId_key" ON "CatalogStudioAuditEvent"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogStudioAuditEvent_idempotencyKey_key" ON "CatalogStudioAuditEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "CatalogStudioAuditEvent_occurredAt_idx" ON "CatalogStudioAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "CatalogStudioAuditEvent_entityType_entityId_idx" ON "CatalogStudioAuditEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "CatalogStudioAuditEvent_entityCode_idx" ON "CatalogStudioAuditEvent"("entityCode");

-- CreateIndex
CREATE UNIQUE INDEX "RulesStudioVersion_versionCode_key" ON "RulesStudioVersion"("versionCode");

-- CreateIndex
CREATE UNIQUE INDEX "RulesStudioVersion_idempotencyKey_key" ON "RulesStudioVersion"("idempotencyKey");

-- CreateIndex
CREATE INDEX "RulesStudioVersion_publishedAt_idx" ON "RulesStudioVersion"("publishedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "RulesStudioAuditEvent_eventId_key" ON "RulesStudioAuditEvent"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "RulesStudioAuditEvent_idempotencyKey_key" ON "RulesStudioAuditEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "RulesStudioAuditEvent_occurredAt_idx" ON "RulesStudioAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "RulesStudioAuditEvent_entityType_entityId_idx" ON "RulesStudioAuditEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "RulesStudioAuditEvent_entityCode_idx" ON "RulesStudioAuditEvent"("entityCode");

-- CreateIndex
CREATE UNIQUE INDEX "IamUser_userId_key" ON "IamUser"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "IamUser_normalizedMobile_key" ON "IamUser"("normalizedMobile");

-- CreateIndex
CREATE INDEX "IamUser_roleId_idx" ON "IamUser"("roleId");

-- CreateIndex
CREATE INDEX "IamUser_status_idx" ON "IamUser"("status");

-- CreateIndex
CREATE INDEX "IamUser_accountType_idx" ON "IamUser"("accountType");

-- CreateIndex
CREATE INDEX "IamUser_assignedStationCode_idx" ON "IamUser"("assignedStationCode");

-- CreateIndex
CREATE INDEX "IamUser_linkedDistributorId_idx" ON "IamUser"("linkedDistributorId");

-- CreateIndex
CREATE INDEX "IamUser_linkedCustomerId_idx" ON "IamUser"("linkedCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "IamUserSession_sessionId_key" ON "IamUserSession"("sessionId");

-- CreateIndex
CREATE INDEX "IamUserSession_userRecordId_status_idx" ON "IamUserSession"("userRecordId", "status");

-- CreateIndex
CREATE INDEX "IamUserSession_userId_status_idx" ON "IamUserSession"("userId", "status");

-- CreateIndex
CREATE INDEX "IamUserSession_lastActivityAt_idx" ON "IamUserSession"("lastActivityAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "IamUserBinding_bindingId_key" ON "IamUserBinding"("bindingId");

-- CreateIndex
CREATE INDEX "IamUserBinding_userRecordId_isCurrent_idx" ON "IamUserBinding"("userRecordId", "isCurrent");

-- CreateIndex
CREATE INDEX "IamUserBinding_userId_bindingType_isCurrent_idx" ON "IamUserBinding"("userId", "bindingType", "isCurrent");

-- CreateIndex
CREATE UNIQUE INDEX "IamPasswordResetEvent_resetId_key" ON "IamPasswordResetEvent"("resetId");

-- CreateIndex
CREATE UNIQUE INDEX "IamPasswordResetEvent_idempotencyKey_key" ON "IamPasswordResetEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "IamPasswordResetEvent_userRecordId_createdAt_idx" ON "IamPasswordResetEvent"("userRecordId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "IamAuditEvent_eventId_key" ON "IamAuditEvent"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "IamAuditEvent_idempotencyKey_key" ON "IamAuditEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "IamAuditEvent_occurredAt_idx" ON "IamAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "IamAuditEvent_targetUserId_idx" ON "IamAuditEvent"("targetUserId");

-- CreateIndex
CREATE INDEX "IamAuditEvent_action_idx" ON "IamAuditEvent"("action");

-- CreateIndex
CREATE INDEX "IamAuditEvent_actorRole_idx" ON "IamAuditEvent"("actorRole");

-- CreateIndex
CREATE UNIQUE INDEX "CommsBusinessEvent_eventId_key" ON "CommsBusinessEvent"("eventId");

-- CreateIndex
CREATE INDEX "CommsBusinessEvent_eventType_idx" ON "CommsBusinessEvent"("eventType");

-- CreateIndex
CREATE INDEX "CommsBusinessEvent_orderCode_idx" ON "CommsBusinessEvent"("orderCode");

-- CreateIndex
CREATE INDEX "CommsBusinessEvent_occurredAt_idx" ON "CommsBusinessEvent"("occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "CommsUserNotification_notificationId_key" ON "CommsUserNotification"("notificationId");

-- CreateIndex
CREATE INDEX "CommsUserNotification_recipientUserId_createdAt_idx" ON "CommsUserNotification"("recipientUserId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "CommsUserNotification_recipientRole_idx" ON "CommsUserNotification"("recipientRole");

-- CreateIndex
CREATE INDEX "CommsUserNotification_category_idx" ON "CommsUserNotification"("category");

-- CreateIndex
CREATE INDEX "CommsUserNotification_readAt_idx" ON "CommsUserNotification"("readAt");

-- CreateIndex
CREATE INDEX "CommsUserNotification_orderCode_idx" ON "CommsUserNotification"("orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "CommsWhatsappTemplate_templateId_key" ON "CommsWhatsappTemplate"("templateId");

-- CreateIndex
CREATE UNIQUE INDEX "CommsWhatsappTemplate_templateCode_key" ON "CommsWhatsappTemplate"("templateCode");

-- CreateIndex
CREATE INDEX "CommsWhatsappTemplate_eventType_idx" ON "CommsWhatsappTemplate"("eventType");

-- CreateIndex
CREATE INDEX "CommsWhatsappTemplate_status_idx" ON "CommsWhatsappTemplate"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CommsTemplateVersion_versionId_key" ON "CommsTemplateVersion"("versionId");

-- CreateIndex
CREATE INDEX "CommsTemplateVersion_templateRecordId_versionNumber_idx" ON "CommsTemplateVersion"("templateRecordId", "versionNumber" DESC);

-- CreateIndex
CREATE INDEX "CommsTemplateVersion_templateId_idx" ON "CommsTemplateVersion"("templateId");

-- CreateIndex
CREATE UNIQUE INDEX "CommsMessageAttempt_attemptId_key" ON "CommsMessageAttempt"("attemptId");

-- CreateIndex
CREATE INDEX "CommsMessageAttempt_idempotencyLogicalKey_idx" ON "CommsMessageAttempt"("idempotencyLogicalKey");

-- CreateIndex
CREATE INDEX "CommsMessageAttempt_orderCode_idx" ON "CommsMessageAttempt"("orderCode");

-- CreateIndex
CREATE INDEX "CommsMessageAttempt_eventType_idx" ON "CommsMessageAttempt"("eventType");

-- CreateIndex
CREATE INDEX "CommsMessageAttempt_status_idx" ON "CommsMessageAttempt"("status");

-- CreateIndex
CREATE INDEX "CommsMessageAttempt_templateId_idx" ON "CommsMessageAttempt"("templateId");

-- CreateIndex
CREATE INDEX "CommsMessageAttempt_attemptedAt_idx" ON "CommsMessageAttempt"("attemptedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "CommsNotificationPolicy_eventType_key" ON "CommsNotificationPolicy"("eventType");

-- CreateIndex
CREATE UNIQUE INDEX "CommsAuditEvent_auditId_key" ON "CommsAuditEvent"("auditId");

-- CreateIndex
CREATE UNIQUE INDEX "CommsAuditEvent_idempotencyKey_key" ON "CommsAuditEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "CommsAuditEvent_occurredAt_idx" ON "CommsAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "CommsAuditEvent_entityType_entityId_idx" ON "CommsAuditEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "CommsAuditEvent_templateCode_idx" ON "CommsAuditEvent"("templateCode");

-- CreateIndex
CREATE UNIQUE INDEX "PortalOrderRecord_orderCode_key" ON "PortalOrderRecord"("orderCode");

-- CreateIndex
CREATE INDEX "PortalOrderRecord_distributorPartyId_idx" ON "PortalOrderRecord"("distributorPartyId");

-- CreateIndex
CREATE INDEX "PortalOrderRecord_customerPartyId_idx" ON "PortalOrderRecord"("customerPartyId");

-- CreateIndex
CREATE INDEX "PortalOrderRecord_billingPartyId_idx" ON "PortalOrderRecord"("billingPartyId");

-- CreateIndex
CREATE INDEX "PortalOrderRecord_orderStatus_idx" ON "PortalOrderRecord"("orderStatus");

-- CreateIndex
CREATE INDEX "PortalOrderRecord_latestEventAt_idx" ON "PortalOrderRecord"("latestEventAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PortalOrderDraft_draftId_key" ON "PortalOrderDraft"("draftId");

-- CreateIndex
CREATE INDEX "PortalOrderDraft_ownerAccountId_updatedAt_idx" ON "PortalOrderDraft"("ownerAccountId", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PortalSavedTemplate_templateId_key" ON "PortalSavedTemplate"("templateId");

-- CreateIndex
CREATE INDEX "PortalSavedTemplate_ownerAccountId_updatedAt_idx" ON "PortalSavedTemplate"("ownerAccountId", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PortalPaymentRecord_paymentId_key" ON "PortalPaymentRecord"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "PortalPaymentRecord_idempotencyKey_key" ON "PortalPaymentRecord"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PortalPaymentRecord_payerAccountId_recordedAt_idx" ON "PortalPaymentRecord"("payerAccountId", "recordedAt" DESC);

-- CreateIndex
CREATE INDEX "PortalPaymentRecord_orderCode_idx" ON "PortalPaymentRecord"("orderCode");

-- CreateIndex
CREATE INDEX "PortalPaymentRecord_status_idx" ON "PortalPaymentRecord"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PortalSupportTicket_ticketId_key" ON "PortalSupportTicket"("ticketId");

-- CreateIndex
CREATE INDEX "PortalSupportTicket_ownerAccountId_updatedAt_idx" ON "PortalSupportTicket"("ownerAccountId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "PortalSupportTicket_orderCode_idx" ON "PortalSupportTicket"("orderCode");

-- CreateIndex
CREATE INDEX "PortalSupportTicket_status_idx" ON "PortalSupportTicket"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PortalSupportMessage_messageId_key" ON "PortalSupportMessage"("messageId");

-- CreateIndex
CREATE INDEX "PortalSupportMessage_ticketRecordId_createdAt_idx" ON "PortalSupportMessage"("ticketRecordId", "createdAt");

-- CreateIndex
CREATE INDEX "PortalSupportMessage_ticketId_idx" ON "PortalSupportMessage"("ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "PortalNotification_notificationId_key" ON "PortalNotification"("notificationId");

-- CreateIndex
CREATE INDEX "PortalNotification_recipientUserId_createdAt_idx" ON "PortalNotification"("recipientUserId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PortalNotification_ownerAccountId_idx" ON "PortalNotification"("ownerAccountId");

-- CreateIndex
CREATE INDEX "PortalNotification_readAt_idx" ON "PortalNotification"("readAt");

-- CreateIndex
CREATE UNIQUE INDEX "PublicTrackingLink_trackingLinkId_key" ON "PublicTrackingLink"("trackingLinkId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicTrackingLink_tokenHash_key" ON "PublicTrackingLink"("tokenHash");

-- CreateIndex
CREATE INDEX "PublicTrackingLink_orderCode_idx" ON "PublicTrackingLink"("orderCode");

-- CreateIndex
CREATE INDEX "PublicTrackingLink_expiresAt_idx" ON "PublicTrackingLink"("expiresAt");

-- CreateIndex
CREATE INDEX "PublicTrackingLink_revokedAt_idx" ON "PublicTrackingLink"("revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PublicTrackingOrderSnapshot_orderCode_key" ON "PublicTrackingOrderSnapshot"("orderCode");

-- CreateIndex
CREATE INDEX "PublicTrackingOrderSnapshot_overallLifecycleState_idx" ON "PublicTrackingOrderSnapshot"("overallLifecycleState");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsParty_partyId_key" ON "AnalyticsParty"("partyId");

-- CreateIndex
CREATE INDEX "AnalyticsParty_partyType_idx" ON "AnalyticsParty"("partyType");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsOrderRecord_orderId_key" ON "AnalyticsOrderRecord"("orderId");

-- CreateIndex
CREATE INDEX "AnalyticsOrderRecord_status_idx" ON "AnalyticsOrderRecord"("status");

-- CreateIndex
CREATE INDEX "AnalyticsOrderRecord_createdAtEvent_idx" ON "AnalyticsOrderRecord"("createdAtEvent" DESC);

-- CreateIndex
CREATE INDEX "AnalyticsOrderRecord_approvedAt_idx" ON "AnalyticsOrderRecord"("approvedAt" DESC);

-- CreateIndex
CREATE INDEX "AnalyticsOrderRecord_readyAt_idx" ON "AnalyticsOrderRecord"("readyAt" DESC);

-- CreateIndex
CREATE INDEX "AnalyticsOrderRecord_distributorId_idx" ON "AnalyticsOrderRecord"("distributorId");

-- CreateIndex
CREATE INDEX "AnalyticsOrderRecord_salesRepresentativeId_idx" ON "AnalyticsOrderRecord"("salesRepresentativeId");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsStationOperation_operationId_key" ON "AnalyticsStationOperation"("operationId");

-- CreateIndex
CREATE INDEX "AnalyticsStationOperation_stationId_completedAt_idx" ON "AnalyticsStationOperation"("stationId", "completedAt" DESC);

-- CreateIndex
CREATE INDEX "AnalyticsStationOperation_orderId_idx" ON "AnalyticsStationOperation"("orderId");

-- CreateIndex
CREATE INDEX "AnalyticsStationOperation_doorId_idx" ON "AnalyticsStationOperation"("doorId");

-- CreateIndex
CREATE INDEX "AnalyticsStationOperation_status_idx" ON "AnalyticsStationOperation"("status");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsQualityInspection_inspectionId_key" ON "AnalyticsQualityInspection"("inspectionId");

-- CreateIndex
CREATE INDEX "AnalyticsQualityInspection_inspectedAt_idx" ON "AnalyticsQualityInspection"("inspectedAt" DESC);

-- CreateIndex
CREATE INDEX "AnalyticsQualityInspection_doorId_idx" ON "AnalyticsQualityInspection"("doorId");

-- CreateIndex
CREATE INDEX "AnalyticsQualityInspection_orderId_idx" ON "AnalyticsQualityInspection"("orderId");

-- CreateIndex
CREATE INDEX "AnalyticsQualityInspection_result_idx" ON "AnalyticsQualityInspection"("result");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsMaterialMovement_movementId_key" ON "AnalyticsMaterialMovement"("movementId");

-- CreateIndex
CREATE INDEX "AnalyticsMaterialMovement_materialId_occurredAt_idx" ON "AnalyticsMaterialMovement"("materialId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "AnalyticsMaterialMovement_movementType_idx" ON "AnalyticsMaterialMovement"("movementType");

-- CreateIndex
CREATE INDEX "AnalyticsMaterialMovement_occurredAt_idx" ON "AnalyticsMaterialMovement"("occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsMaterialConsumption_consumptionId_key" ON "AnalyticsMaterialConsumption"("consumptionId");

-- CreateIndex
CREATE INDEX "AnalyticsMaterialConsumption_materialId_recordedAt_idx" ON "AnalyticsMaterialConsumption"("materialId", "recordedAt" DESC);

-- CreateIndex
CREATE INDEX "AnalyticsMaterialConsumption_recordedAt_idx" ON "AnalyticsMaterialConsumption"("recordedAt" DESC);

-- CreateIndex
CREATE INDEX "AnalyticsMaterialConsumption_hasMeasuredWaste_idx" ON "AnalyticsMaterialConsumption"("hasMeasuredWaste");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsAuditEvent_eventId_key" ON "AnalyticsAuditEvent"("eventId");

-- CreateIndex
CREATE INDEX "AnalyticsAuditEvent_occurredAt_idx" ON "AnalyticsAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "CentralAuditActorProfile_actorId_key" ON "CentralAuditActorProfile"("actorId");

-- CreateIndex
CREATE INDEX "CentralAuditActorProfile_currentRoleKey_idx" ON "CentralAuditActorProfile"("currentRoleKey");

-- CreateIndex
CREATE INDEX "CentralAuditActorProfile_accountStatus_idx" ON "CentralAuditActorProfile"("accountStatus");

-- CreateIndex
CREATE UNIQUE INDEX "CentralAuditEvent_eventId_key" ON "CentralAuditEvent"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "CentralAuditEvent_dedupeKey_key" ON "CentralAuditEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "CentralAuditEvent_occurredAt_sequenceNo_idx" ON "CentralAuditEvent"("occurredAt" DESC, "sequenceNo" DESC);

-- CreateIndex
CREATE INDEX "CentralAuditEvent_eventCategory_idx" ON "CentralAuditEvent"("eventCategory");

-- CreateIndex
CREATE INDEX "CentralAuditEvent_operationGroup_idx" ON "CentralAuditEvent"("operationGroup");

-- CreateIndex
CREATE INDEX "CentralAuditEvent_eventStatus_idx" ON "CentralAuditEvent"("eventStatus");

-- CreateIndex
CREATE INDEX "CentralAuditEvent_actorId_idx" ON "CentralAuditEvent"("actorId");

-- CreateIndex
CREATE INDEX "CentralAuditEvent_entityType_entityId_idx" ON "CentralAuditEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "CentralAuditEvent_relatedOrderId_idx" ON "CentralAuditEvent"("relatedOrderId");

-- CreateIndex
CREATE INDEX "CentralAuditEvent_correlationId_idx" ON "CentralAuditEvent"("correlationId");

-- CreateIndex
CREATE INDEX "CentralAuditEvent_recordOrigin_idx" ON "CentralAuditEvent"("recordOrigin");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowDefinition_workflowDefinitionId_key" ON "WorkflowDefinition"("workflowDefinitionId");

-- CreateIndex
CREATE INDEX "WorkflowDefinition_status_effectiveAt_idx" ON "WorkflowDefinition"("status", "effectiveAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowInstance_workflowInstanceId_key" ON "WorkflowInstance"("workflowInstanceId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowInstance_commercialOrderId_key" ON "WorkflowInstance"("commercialOrderId");

-- CreateIndex
CREATE INDEX "WorkflowInstance_currentMajorStage_idx" ON "WorkflowInstance"("currentMajorStage");

-- CreateIndex
CREATE INDEX "WorkflowInstance_overallStatus_idx" ON "WorkflowInstance"("overallStatus");

-- CreateIndex
CREATE INDEX "WorkflowInstance_latestEventAt_idx" ON "WorkflowInstance"("latestEventAt" DESC);

-- CreateIndex
CREATE INDEX "WorkflowInstance_source_idx" ON "WorkflowInstance"("source");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowStageInstance_stageInstanceId_key" ON "WorkflowStageInstance"("stageInstanceId");

-- CreateIndex
CREATE INDEX "WorkflowStageInstance_workflowInstanceId_idx" ON "WorkflowStageInstance"("workflowInstanceId");

-- CreateIndex
CREATE INDEX "WorkflowStageInstance_stageCode_status_idx" ON "WorkflowStageInstance"("stageCode", "status");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowStageInstance_workflowInstanceId_stageCode_key" ON "WorkflowStageInstance"("workflowInstanceId", "stageCode");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowTask_taskId_key" ON "WorkflowTask"("taskId");

-- CreateIndex
CREATE INDEX "WorkflowTask_workflowInstanceId_idx" ON "WorkflowTask"("workflowInstanceId");

-- CreateIndex
CREATE INDEX "WorkflowTask_commercialOrderId_idx" ON "WorkflowTask"("commercialOrderId");

-- CreateIndex
CREATE INDEX "WorkflowTask_departmentCode_status_idx" ON "WorkflowTask"("departmentCode", "status");

-- CreateIndex
CREATE INDEX "WorkflowTask_assignedUserId_idx" ON "WorkflowTask"("assignedUserId");

-- CreateIndex
CREATE INDEX "WorkflowTask_dueAt_idx" ON "WorkflowTask"("dueAt");

-- CreateIndex
CREATE INDEX "WorkflowTask_source_idx" ON "WorkflowTask"("source");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowDependency_dependencyId_key" ON "WorkflowDependency"("dependencyId");

-- CreateIndex
CREATE INDEX "WorkflowDependency_workflowInstanceId_idx" ON "WorkflowDependency"("workflowInstanceId");

-- CreateIndex
CREATE INDEX "WorkflowDependency_predecessorTaskId_idx" ON "WorkflowDependency"("predecessorTaskId");

-- CreateIndex
CREATE INDEX "WorkflowDependency_successorTaskId_idx" ON "WorkflowDependency"("successorTaskId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowBlocker_blockerId_key" ON "WorkflowBlocker"("blockerId");

-- CreateIndex
CREATE INDEX "WorkflowBlocker_workflowInstanceId_idx" ON "WorkflowBlocker"("workflowInstanceId");

-- CreateIndex
CREATE INDEX "WorkflowBlocker_commercialOrderId_idx" ON "WorkflowBlocker"("commercialOrderId");

-- CreateIndex
CREATE INDEX "WorkflowBlocker_category_status_idx" ON "WorkflowBlocker"("category", "status");

-- CreateIndex
CREATE INDEX "WorkflowBlocker_severity_idx" ON "WorkflowBlocker"("severity");

-- CreateIndex
CREATE INDEX "WorkflowBlocker_source_idx" ON "WorkflowBlocker"("source");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowEvent_eventId_key" ON "WorkflowEvent"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowEvent_dedupeKey_key" ON "WorkflowEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "WorkflowEvent_workflowInstanceId_occurredAt_sequenceNo_idx" ON "WorkflowEvent"("workflowInstanceId", "occurredAt" DESC, "sequenceNo" DESC);

-- CreateIndex
CREATE INDEX "WorkflowEvent_commercialOrderId_idx" ON "WorkflowEvent"("commercialOrderId");

-- CreateIndex
CREATE INDEX "WorkflowEvent_eventType_idx" ON "WorkflowEvent"("eventType");

-- CreateIndex
CREATE INDEX "WorkflowEvent_occurredAt_idx" ON "WorkflowEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "WorkflowEvent_source_idx" ON "WorkflowEvent"("source");

-- CreateIndex
CREATE UNIQUE INDEX "FactorySettingsSnapshot_snapshotCode_key" ON "FactorySettingsSnapshot"("snapshotCode");

-- CreateIndex
CREATE INDEX "FactorySettingsSnapshot_createdAt_idx" ON "FactorySettingsSnapshot"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "FactorySettingsSnapshot_source_idx" ON "FactorySettingsSnapshot"("source");

-- CreateIndex
CREATE UNIQUE INDEX "FactorySettingsAuditEvent_eventId_key" ON "FactorySettingsAuditEvent"("eventId");

-- CreateIndex
CREATE INDEX "FactorySettingsAuditEvent_occurredAt_idx" ON "FactorySettingsAuditEvent"("occurredAt" DESC);

-- CreateIndex
CREATE INDEX "FactorySettingsAuditEvent_sectionCode_idx" ON "FactorySettingsAuditEvent"("sectionCode");

-- CreateIndex
CREATE INDEX "FactorySettingsAuditEvent_source_idx" ON "FactorySettingsAuditEvent"("source");

-- AddForeignKey
ALTER TABLE "AuthAuditLog" ADD CONSTRAINT "AuthAuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialOrderLine" ADD CONSTRAINT "CommercialOrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CommercialOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoorUnit" ADD CONSTRAINT "DoorUnit_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CommercialOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoorUnit" ADD CONSTRAINT "DoorUnit_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "CommercialOrderLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_doorUnitId_fkey" FOREIGN KEY ("doorUnitId") REFERENCES "DoorUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentCollection" ADD CONSTRAINT "PaymentCollection_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CommercialOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManufacturingOrder" ADD CONSTRAINT "ManufacturingOrder_doorSeriesId_fkey" FOREIGN KEY ("doorSeriesId") REFERENCES "DoorSeries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MesBatch" ADD CONSTRAINT "MesBatch_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ManufacturingOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MesStageEvent" ADD CONSTRAINT "MesStageEvent_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MesBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderBatch" ADD CONSTRAINT "WorkOrderBatch_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderUnit" ADD CONSTRAINT "WorkOrderUnit_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderMaterialRequirement" ADD CONSTRAINT "WorkOrderMaterialRequirement_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderMaterialIssue" ADD CONSTRAINT "WorkOrderMaterialIssue_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderHoldRecord" ADD CONSTRAINT "WorkOrderHoldRecord_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderOperationRef" ADD CONSTRAINT "WorkOrderOperationRef_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderEventLog" ADD CONSTRAINT "WorkOrderEventLog_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDefectRecord" ADD CONSTRAINT "QualityDefectRecord_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "QualityInspectionRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityReworkPlan" ADD CONSTRAINT "QualityReworkPlan_sourceInspectionId_fkey" FOREIGN KEY ("sourceInspectionId") REFERENCES "QualityInspectionRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityAuditEvent" ADD CONSTRAINT "QualityAuditEvent_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "QualityInspectionRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IamUserSession" ADD CONSTRAINT "IamUserSession_userRecordId_fkey" FOREIGN KEY ("userRecordId") REFERENCES "IamUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IamUserBinding" ADD CONSTRAINT "IamUserBinding_userRecordId_fkey" FOREIGN KEY ("userRecordId") REFERENCES "IamUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IamPasswordResetEvent" ADD CONSTRAINT "IamPasswordResetEvent_userRecordId_fkey" FOREIGN KEY ("userRecordId") REFERENCES "IamUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IamAuditEvent" ADD CONSTRAINT "IamAuditEvent_targetUserRecordId_fkey" FOREIGN KEY ("targetUserRecordId") REFERENCES "IamUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommsUserNotification" ADD CONSTRAINT "CommsUserNotification_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "CommsBusinessEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommsTemplateVersion" ADD CONSTRAINT "CommsTemplateVersion_templateRecordId_fkey" FOREIGN KEY ("templateRecordId") REFERENCES "CommsWhatsappTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommsMessageAttempt" ADD CONSTRAINT "CommsMessageAttempt_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "CommsBusinessEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommsMessageAttempt" ADD CONSTRAINT "CommsMessageAttempt_templateRecordId_fkey" FOREIGN KEY ("templateRecordId") REFERENCES "CommsWhatsappTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortalSupportMessage" ADD CONSTRAINT "PortalSupportMessage_ticketRecordId_fkey" FOREIGN KEY ("ticketRecordId") REFERENCES "PortalSupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowStageInstance" ADD CONSTRAINT "WorkflowStageInstance_workflowInstanceId_fkey" FOREIGN KEY ("workflowInstanceId") REFERENCES "WorkflowInstance"("workflowInstanceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowTask" ADD CONSTRAINT "WorkflowTask_workflowInstanceId_fkey" FOREIGN KEY ("workflowInstanceId") REFERENCES "WorkflowInstance"("workflowInstanceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowBlocker" ADD CONSTRAINT "WorkflowBlocker_workflowInstanceId_fkey" FOREIGN KEY ("workflowInstanceId") REFERENCES "WorkflowInstance"("workflowInstanceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_workflowInstanceId_fkey" FOREIGN KEY ("workflowInstanceId") REFERENCES "WorkflowInstance"("workflowInstanceId") ON DELETE CASCADE ON UPDATE CASCADE;
