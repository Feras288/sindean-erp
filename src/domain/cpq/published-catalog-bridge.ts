import { evaluateBomForConfig } from "@/domain/catalog-studio/engine";
import type {
  CatalogBomRule,
  CatalogCompatibilityRule,
  CatalogFinishItem,
  CatalogFrameTrimItem,
  CatalogLockItem,
  CatalogMaterialMasterItem,
  CatalogModelItem,
  CatalogPricingPolicy,
  CatalogRoutingDefinition,
  CatalogSnapshotPayload,
} from "@/domain/catalog-studio/types";
import type {
  ArchitraveOption,
  DoorColorCode,
  DoorConfiguration,
  DoorModelCode,
  FrameOption,
  LockType,
} from "./types";

/**
 * Lightweight serializable published catalog snapshot shared live from Screen 16
 * (`/api/catalog-studio/published`) into Screen 03 (`/configurator`),
 * Screen 04 (`/order-review`), and Screen 07 (`/approval`).
 *
 * STRICT INVARIANT: Always derived exclusively from the currently PUBLISHED catalog
 * version (CAT-V*) — NEVER from unpublished drafts!
 */
export interface PublishedCatalogRuntimeModel {
  code: string;
  nameAr: string;
  subtitleAr: string;
  descriptionAr: string;
  basePriceHalala: number;
  hasGlassInsert: boolean;
  status: "ACTIVE" | "ARCHIVED";
  definitionVersion: string;
}

export interface PublishedCatalogRuntimeFinish {
  code: string;
  sku: string;
  nameAr: string;
  priceDeltaHalala: number;
  availableForNewOrders: boolean;
  visibilityPolicy: CatalogFinishItem["visibilityPolicy"];
  baseHex: string;
  grainHex: string;
  highlightHex: string;
  frameHex: string;
  isLightSurface: boolean;
  status: "ACTIVE" | "ARCHIVED";
}

export interface PublishedCatalogRuntimeLock {
  catalogCode: string;
  cpqCode: LockType;
  nameAr: string;
  priceDeltaHalala: number;
  compatibleModelCodes: string[];
  requiresSpecialNote: boolean;
}

export interface PublishedCatalogRuntimeFrameTrim {
  catalogCode: string;
  itemKind: "FRAME" | "ARCHITRAVE";
  nameAr: string;
  minWallThicknessMm: number;
  maxWallThicknessMm: number;
  priceDeltaHalala: number;
  piecesPerDoorHint: number;
}

export interface PublishedCatalogRuntimeContext {
  catalogVersion: string;
  generatedAt: string;
  models: PublishedCatalogRuntimeModel[];
  modelsByCode: Record<string, PublishedCatalogRuntimeModel>;
  finishes: PublishedCatalogRuntimeFinish[];
  finishesByCode: Record<string, PublishedCatalogRuntimeFinish>;
  locksByCpqCode: Partial<Record<LockType, PublishedCatalogRuntimeLock>>;
  framesByCatalogCode: Record<string, PublishedCatalogRuntimeFrameTrim>;
  architravesByCpqCode: Partial<Record<ArchitraveOption, PublishedCatalogRuntimeFrameTrim>>;
  compatibilityByPair: Record<
    string,
    { compatible: boolean; blockReasonAr: string | null }
  >;
  pricingPolicy: CatalogPricingPolicy;
  /** Present for internal factory consumers (Screen 07 Approval BOM & Routing freezing) */
  internalBom?: {
    materials: CatalogMaterialMasterItem[];
    bomRules: CatalogBomRule[];
    routingDefinitions: CatalogRoutingDefinition[];
  };
}

export interface PublishedCatalogConsumerInput {
  catalogVersion: string;
  generatedAt: string;
  models: CatalogModelItem[];
  finishes: Array<CatalogFinishItem & { availableForNewOrders: boolean }>;
  locks: CatalogLockItem[];
  framesAndTrims: CatalogFrameTrimItem[];
  compatibilityRules: CatalogCompatibilityRule[];
  pricingPolicy: CatalogPricingPolicy;
  materials?: CatalogMaterialMasterItem[];
  bomRules?: CatalogBomRule[];
  routingDefinitions?: CatalogRoutingDefinition[];
}

export function mapCatalogLockCodeToCpq(code: string): LockType | null {
  const upper = code.trim().toUpperCase();
  if (upper === "LOCK-STD") return "standard";
  if (upper === "LOCK-PRIV") return "privacy";
  if (upper === "LOCK-SPEC") return "special_heavy";
  return null;
}

export function mapCpqLockToCatalogCode(lockType: LockType): string {
  if (lockType === "privacy") return "LOCK-PRIV";
  if (lockType === "special_heavy") return "LOCK-SPEC";
  return "LOCK-STD";
}

export function mapCpqFrameToCatalogCode(
  frameOption: FrameOption,
  wallThicknessMm: number
): string {
  if (frameOption === "without_frame") return "FRM-NONE";
  return wallThicknessMm > 180 ? "FRM-WIDE" : "FRM-STD";
}

export function mapCpqArchitraveToCatalogCode(arch: ArchitraveOption): string {
  if (arch === "both_sides") return "TRM-BOTH";
  if (arch === "one_side") return "TRM-ONE";
  return "TRM-NONE";
}

/**
 * Canonical Material ID Bridge between Screen 16 Catalog Studio & Screen 07 Approval Stock codes.
 */
export function mapCatalogMaterialIdToApprovalStockCode(
  materialId: string
): string | null {
  const upper = materialId.trim().toUpperCase();
  if (
    upper === "MAT-LOCK-001" ||
    upper === "MAT-LOCK-PRIV" ||
    upper === "MAT-LOCK-SPEC" ||
    upper === "MAT-LOCK-STD"
  ) {
    return "MAT-LOCK-STD";
  }
  if (upper === "MAT-HINGE-001" || upper === "MAT-HINGE-HD") {
    return "MAT-HINGE-HD";
  }
  if (upper === "MAT-ARCH-001" || upper === "MAT-ARCH-WPC") {
    return "MAT-ARCH-WPC";
  }
  if (upper === "MAT-RUBBER-001" || upper === "MAT-RUBBER-SEAL") {
    return "MAT-RUBBER-SEAL";
  }
  return null;
}

export function buildPublishedCatalogRuntimeContext(
  payload: PublishedCatalogConsumerInput
): PublishedCatalogRuntimeContext {
  const models: PublishedCatalogRuntimeModel[] = payload.models.map((m) => ({
    code: m.code,
    nameAr: m.nameAr,
    subtitleAr: m.subtitleAr,
    descriptionAr: m.descriptionAr,
    basePriceHalala: m.basePriceHalala,
    hasGlassInsert: m.hasGlassInsert,
    status: m.status,
    definitionVersion: m.definitionVersion,
  }));

  const modelsByCode = Object.fromEntries(models.map((m) => [m.code, m]));

  const finishes: PublishedCatalogRuntimeFinish[] = payload.finishes.map((f) => ({
    code: f.code,
    sku: f.sku,
    nameAr: f.nameAr,
    priceDeltaHalala: f.priceDeltaHalala,
    availableForNewOrders: f.availableForNewOrders,
    visibilityPolicy: f.visibilityPolicy,
    baseHex: f.baseHex,
    grainHex: f.grainHex,
    highlightHex: f.highlightHex,
    frameHex: f.frameHex,
    isLightSurface: f.isLightSurface,
    status: f.status,
  }));

  const finishesByCode = Object.fromEntries(finishes.map((f) => [f.code, f]));

  const locksByCpqCode: Partial<Record<LockType, PublishedCatalogRuntimeLock>> = {};
  for (const l of payload.locks) {
    const cpqCode = mapCatalogLockCodeToCpq(l.code);
    if (cpqCode) {
      locksByCpqCode[cpqCode] = {
        catalogCode: l.code,
        cpqCode,
        nameAr: l.nameAr,
        priceDeltaHalala: l.priceDeltaHalala,
        compatibleModelCodes: l.compatibleModelCodes,
        requiresSpecialNote: l.requiresSpecialNote,
      };
    }
  }

  const framesByCatalogCode: Record<string, PublishedCatalogRuntimeFrameTrim> = {};
  const architravesByCpqCode: Partial<
    Record<ArchitraveOption, PublishedCatalogRuntimeFrameTrim>
  > = {};

  for (const ft of payload.framesAndTrims) {
    const mapped: PublishedCatalogRuntimeFrameTrim = {
      catalogCode: ft.code,
      itemKind: ft.itemKind,
      nameAr: ft.nameAr,
      minWallThicknessMm: ft.minWallThicknessMm,
      maxWallThicknessMm: ft.maxWallThicknessMm,
      priceDeltaHalala: ft.priceDeltaHalala,
      piecesPerDoorHint: ft.piecesPerDoorHint,
    };
    if (ft.itemKind === "FRAME") {
      framesByCatalogCode[ft.code] = mapped;
    } else {
      if (ft.code === "TRM-BOTH") architravesByCpqCode.both_sides = mapped;
      else if (ft.code === "TRM-ONE") architravesByCpqCode.one_side = mapped;
      else if (ft.code === "TRM-NONE") architravesByCpqCode.none = mapped;
    }
  }

  const compatibilityByPair: Record<
    string,
    { compatible: boolean; blockReasonAr: string | null }
  > = {};
  for (const rule of payload.compatibilityRules) {
    compatibilityByPair[`${rule.modelCode}::${rule.finishCode}`] = {
      compatible: rule.compatible,
      blockReasonAr: rule.blockReasonAr,
    };
  }

  return {
    catalogVersion: payload.catalogVersion,
    generatedAt: payload.generatedAt,
    models,
    modelsByCode,
    finishes,
    finishesByCode,
    locksByCpqCode,
    framesByCatalogCode,
    architravesByCpqCode,
    compatibilityByPair,
    pricingPolicy: payload.pricingPolicy,
    ...(payload.materials && payload.bomRules && payload.routingDefinitions
      ? {
          internalBom: {
            materials: payload.materials,
            bomRules: payload.bomRules,
            routingDefinitions: payload.routingDefinitions,
          },
        }
      : {}),
  };
}

/**
 * Checks technical Model × Finish compatibility using live Published Catalog rules when present,
 * falling back cleanly to the static CPQ matrix when omitted.
 */
export function checkPublishedModelFinishCompatibility(
  color: DoorColorCode,
  model: DoorModelCode,
  publishedCatalog?: PublishedCatalogRuntimeContext | null
): { compatible: boolean; blockReasonAr: string | null } {
  if (!publishedCatalog) {
    return {
      compatible: !(color === "dark_walnut" && model === "GLASS-S"),
      blockReasonAr: null,
    };
  }
  const entry = publishedCatalog.compatibilityByPair[`${model}::${color}`];
  if (!entry) {
    return { compatible: true, blockReasonAr: null };
  }
  return entry;
}

/**
 * Evaluates a single CPQ/Approval door line against the live Published Catalog BOM rules
 * using the safe zero-eval math formula engine, returning per-Approval-stock-code base
 * quantities and published waste rates.
 */
export function evaluatePublishedCatalogBomForDoorLine(params: {
  configuration: DoorConfiguration;
  quantity: number;
  publishedCatalog: PublishedCatalogRuntimeContext;
}): Record<string, { baseQty: number; wasteRate: number; formulaHint: string }> {
  const { configuration, quantity, publishedCatalog } = params;
  const result: Record<
    string,
    { baseQty: number; wasteRate: number; formulaHint: string }
  > = {};

  if (!publishedCatalog.internalBom || quantity <= 0) {
    return result;
  }

  const pseudoSnapshot: CatalogSnapshotPayload = {
    versionCode: publishedCatalog.catalogVersion,
    models: [],
    finishes: [],
    locks: [],
    framesAndTrims: [],
    materials: publishedCatalog.internalBom.materials,
    bomRules: publishedCatalog.internalBom.bomRules,
    routingDefinitions: publishedCatalog.internalBom.routingDefinitions,
    compatibilityRules: [],
    pricingPolicy: publishedCatalog.pricingPolicy,
  };

  const evalRes = evaluateBomForConfig(pseudoSnapshot, {
    modelCode: configuration.model,
    finishCode: configuration.color,
    widthMm: configuration.openingWidthMm,
    heightMm: configuration.openingHeightMm,
    wallThicknessMm: configuration.wallThicknessMm,
    openingDirection: `${configuration.hingeSide}_${configuration.swingDirection}` as
      | "right_push"
      | "left_push"
      | "right_pull"
      | "left_pull",
    lockCode: mapCpqLockToCatalogCode(configuration.lockType),
    frameCode: mapCpqFrameToCatalogCode(
      configuration.frameOption,
      configuration.wallThicknessMm
    ),
    architraveCode: mapCpqArchitraveToCatalogCode(configuration.architraveOption),
    doorCount: quantity,
    usePublishedSource: true,
  });

  for (const row of evalRes.rows) {
    if (row.errorAr || row.isConflict) continue;
    const stockCode = mapCatalogMaterialIdToApprovalStockCode(row.materialId);
    if (!stockCode) continue;

    const existing = result[stockCode];
    if (existing) {
      existing.baseQty += row.baseQty;
    } else {
      result[stockCode] = {
        baseQty: row.baseQty,
        wasteRate: row.formulaIncludedWaste ? 0 : row.wasteRate,
        formulaHint: `${row.ruleCode}: ${row.formula}`,
      };
    }
  }

  return result;
}
