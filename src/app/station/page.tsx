import React from "react";
import type { Metadata } from "next";
import {
  resolveStationCode,
  STATION_TERMINAL_ROLES,
} from "@/domain/station/config";
import type { StationTerminalRoleKey } from "@/domain/station/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getStationWorkspace } from "@/lib/db/station-service";
import { StationTerminalClient } from "@/components/station/StationTerminalClient";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "محطة التشغيل — شاشة العامل",
  description:
    "واجهة محطة تشغيل صناعية لعامل المصنع في سنديان — مسح باركود وQR للأبواب، التحقق من المحطة الصحيحة، عداد التشغيل الفعلي، الإبلاغ عن المشكلات وإعادة العمل.",
};

interface StationPageProps {
  searchParams: Promise<{
    station?: string;
    role?: string;
    doorId?: string;
    orderId?: string;
    demo?: string;
  }>;
}

const VALID_ROLES = new Set<StationTerminalRoleKey>(
  Object.keys(STATION_TERMINAL_ROLES) as StationTerminalRoleKey[]
);

export default async function StationPage({ searchParams }: StationPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<StationTerminalRoleKey>({
    currentPath: "/station",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "station_worker",
    internalOnly: true,
  });
  const role = auth.effectiveRole;

  const lockedStation =
    auth.enforced &&
    role === "station_worker" &&
    auth.actor.assignedStationCode
      ? auth.actor.assignedStationCode
      : sp.station;

  let stationCode = resolveStationCode(lockedStation);
  let workspace = await getStationWorkspace({ stationCode, role });

  const normalizedOrderId = sp.orderId?.trim() || null;
  let resolvedDoorId = sp.doorId?.trim() || null;

  if (normalizedOrderId && !resolvedDoorId) {
    const orderDoorsAtStation = [
      ...workspace.stationDoors,
      ...workspace.incomingQueue,
    ].filter(
      (d) => d.orderCode.toUpperCase() === normalizedOrderId.toUpperCase()
    );
    if (orderDoorsAtStation.length > 0) {
      resolvedDoorId = orderDoorsAtStation[0]!.doorCode;
    } else if (!sp.station) {
      const anyOrderDoor = workspace.allDoors.find(
        (d) =>
          d.orderCode.toUpperCase() === normalizedOrderId.toUpperCase() &&
          d.locationStation != null &&
          !d.delivered &&
          d.locationKind !== "ready"
      );
      if (anyOrderDoor?.locationStation) {
        stationCode = resolveStationCode(anyOrderDoor.locationStation);
        workspace = await getStationWorkspace({ stationCode, role });
        resolvedDoorId = anyOrderDoor.doorCode;
      }
    }
  }

  return (
    <StationTerminalClient
      initialWorkspace={workspace}
      initialDoorId={resolvedDoorId}
      initialOrderId={normalizedOrderId}
      initialDemoOpen={resolveDemoFlag(sp.demo, true)}
    />
  );
}
