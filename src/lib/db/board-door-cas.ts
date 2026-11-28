import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * P0-4: Optimistic concurrency control for `ProductionBoardDoor`.
 *
 * Every writer of a door's operational location / history MUST go through these helpers
 * so that two concurrent mutations (e.g. a QC decision and a station scan) can never
 * silently overwrite each other's location or event history ("single operational
 * location" + "never wipe history" invariants).
 *
 * - `claimBoardDoorVersion` takes a short version lease BEFORE an action writes any
 *   satellite rows (inspection, defects, rework plans). Any concurrent writer holding the
 *   previous version is rejected with 409 instead of overwriting.
 * - `casUpdateBoardDoor` persists the door only if the version is still the expected one.
 */

export class ConcurrentDoorModificationError extends Error {
  readonly statusCode = 409;
  readonly code = "CONCURRENT_DOOR_MODIFICATION";
  readonly doorCode: string;

  constructor(doorCode: string) {
    super(
      `تم تعديل الباب ${doorCode} من مستخدم أو محطة أخرى في اللحظة نفسها — حدّث الشاشة وأعد المحاولة.`
    );
    this.name = "ConcurrentDoorModificationError";
    this.doorCode = doorCode;
  }
}

type DoorClient = Pick<Prisma.TransactionClient, "productionBoardDoor">;

/** Claims the door for this action; returns the new (leased) version. */
export async function claimBoardDoorVersion(
  doorCode: string,
  expectedVersion: number | null | undefined,
  client: DoorClient = prisma
): Promise<number> {
  const current = expectedVersion ?? 1;
  const res = await client.productionBoardDoor.updateMany({
    where: { doorCode, version: current },
    data: { version: { increment: 1 } },
  });
  if (res.count === 0) throw new ConcurrentDoorModificationError(doorCode);
  return current + 1;
}

/** Compare-and-swap update; returns the new version. */
export async function casUpdateBoardDoor(
  doorCode: string,
  expectedVersion: number | null | undefined,
  data: Omit<Prisma.ProductionBoardDoorUpdateManyMutationInput, "version">,
  client: DoorClient = prisma
): Promise<number> {
  const current = expectedVersion ?? 1;
  const res = await client.productionBoardDoor.updateMany({
    where: { doorCode, version: current },
    data: { ...data, version: { increment: 1 } },
  });
  if (res.count === 0) throw new ConcurrentDoorModificationError(doorCode);
  return current + 1;
}
