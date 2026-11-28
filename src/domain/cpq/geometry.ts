import { CPQ_GEOMETRY_ALLOWANCES, getEffectiveLeafType } from "./config";
import type { DoorConfiguration, GeometryDerived } from "./types";

/**
 * Pure Geometry Calculator for SINDEAN WPC Doors (Single & Double Leaf).
 * Derives net leaf dimensions from wall opening dimensions & editable allowances,
 * and computes safe visual drawing dimensions that preserve true aspect ratios.
 */
export function computeDoorGeometry(config: DoorConfiguration): GeometryDerived {
  const leafType = getEffectiveLeafType(config);
  const isDouble = leafType === "double";

  const rawW = Number.isFinite(config.openingWidthMm)
    ? config.openingWidthMm
    : isDouble
      ? 1600
      : 900;
  const rawH = Number.isFinite(config.openingHeightMm) ? config.openingHeightMm : 2100;
  const rawWall = Number.isFinite(config.wallThicknessMm) ? config.wallThicknessMm : 150;

  const isWithFrame = config.frameOption === "with_frame";

  const frameDeductionWidthMm = isWithFrame
    ? (CPQ_GEOMETRY_ALLOWANCES.frameJambEachSideMm +
        CPQ_GEOMETRY_ALLOWANCES.installationClearanceEachSideMm) *
      2
    : CPQ_GEOMETRY_ALLOWANCES.framelessClearanceWidthMm;

  const frameDeductionHeightMm = isWithFrame
    ? CPQ_GEOMETRY_ALLOWANCES.frameHeadMm +
      CPQ_GEOMETRY_ALLOWANCES.installationClearanceEachSideMm +
      CPQ_GEOMETRY_ALLOWANCES.floorUndercutMm
    : CPQ_GEOMETRY_ALLOWANCES.framelessClearanceHeightMm;

  const netLeafWidthMm = Math.max(0, Math.round(rawW - frameDeductionWidthMm));
  const netLeafHeightMm = Math.max(0, Math.round(rawH - frameDeductionHeightMm));
  const singleLeafWidthMm = isDouble
    ? Math.max(
        0,
        Math.round((netLeafWidthMm - CPQ_GEOMETRY_ALLOWANCES.centerMeetingGapMm) / 2)
      )
    : netLeafWidthMm;

  // Visual proportions follow true aspect ratio while clamping only extreme invalid inputs
  const maxVisualW = isDouble ? 1950 : 1550;
  const visualWidthMm = Math.min(maxVisualW, Math.max(480, rawW > 0 ? rawW : 900));
  const visualHeightMm = Math.min(2900, Math.max(1500, rawH > 0 ? rawH : 2100));
  const visualWallMm = Math.min(300, Math.max(50, rawWall > 0 ? rawWall : 150));

  const isVisualClamped =
    visualWidthMm !== rawW || visualHeightMm !== rawH || visualWallMm !== rawWall;

  return {
    leafCount: isDouble ? 2 : 1,
    openingWidthMm: rawW,
    openingHeightMm: rawH,
    wallThicknessMm: rawWall,
    netLeafWidthMm,
    singleLeafWidthMm,
    netLeafHeightMm,
    frameDeductionWidthMm,
    frameDeductionHeightMm,
    leafThicknessMm: CPQ_GEOMETRY_ALLOWANCES.leafThicknessMm,
    architraveWidthMm:
      config.architraveOption === "none" ? 0 : CPQ_GEOMETRY_ALLOWANCES.architraveWidthMm,
    aspectRatio: Number((visualWidthMm / visualHeightMm).toFixed(4)),
    isVisualClamped,
    visualWidthMm,
    visualHeightMm,
    visualWallMm,
  };
}
