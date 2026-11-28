import React from "react";
import type { Metadata } from "next";
import { PRODUCTION_BOARD_ROLES } from "@/domain/production-board/config";
import type { ProductionBoardRoleKey } from "@/domain/production-board/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getProductionBoardWorkspace } from "@/lib/db/production-board-service";
import { ProductionBoardClient } from "@/components/production-board/ProductionBoardClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "لوحة قيادة الإنتاج ومراقبة المحطات | SINDEAN سنديان",
  description:
    "برج مراقبة الإنتاج الحي لمصنع سنديان لأبواب WPC — توزيع الأبواب عبر المحطات الخمس وطوابير الانتظار وبوابة فحص الجودة ووضع شاشة الحائط.",
};

interface ProductionBoardPageProps {
  searchParams: Promise<{
    role?: string;
    orderId?: string;
    doorId?: string;
    wallboard?: string;
    demo?: string;
  }>;
}

const VALID_ROLES = new Set<ProductionBoardRoleKey>(
  Object.keys(PRODUCTION_BOARD_ROLES) as ProductionBoardRoleKey[]
);

export default async function ProductionBoardPage({
  searchParams,
}: ProductionBoardPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<ProductionBoardRoleKey>({
    currentPath: "/production-board",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "production_manager",
    internalOnly: true,
  });

  const workspace = await getProductionBoardWorkspace(auth.effectiveRole);

  return (
    <ProductionBoardClient
      initialWorkspace={workspace}
      initialOrderId={sp.orderId ?? null}
      initialDoorId={sp.doorId ?? null}
      initialWallboard={sp.wallboard === "1" || sp.wallboard === "true"}
    />
  );
}
