import type { Metadata } from "next";
import { PaymentsWorkspaceClient } from "@/components/payments/PaymentsWorkspaceClient";
import type { PaymentsRoleKey, PaymentsTabKey } from "@/domain/payments/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getPaymentsWorkspace } from "@/lib/db/payments-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المدفوعات والتحصيلات | SINDEAN سنديان",
  description:
    "مركز إدارة المدفوعات والتحصيلات والتحقق من الإيصالات وكشوف الحساب وحجز التسليم في مصنع سنديان لأبواب WPC.",
};

const VALID_ROLES = new Set<PaymentsRoleKey>([
  "finance_officer",
  "factory_manager",
  "coordinator",
  "sales_rep",
  "distributor",
  "customer",
]);

const VALID_TABS = new Set<PaymentsTabKey>([
  "pending",
  "ledger",
  "statements",
  "ready_unpaid",
]);

interface PaymentsPageProps {
  searchParams: Promise<{
    role?: string;
    tab?: string;
    orderId?: string;
    paymentId?: string;
    partyId?: string;
  }>;
}

export default async function PaymentsPage({ searchParams }: PaymentsPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<PaymentsRoleKey>({
    currentPath: "/payments",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "finance_officer",
    internalOnly: true,
  });

  const initialWorkspace = await getPaymentsWorkspace(auth.effectiveRole, {
    salesRepId: auth.actor.salesRepId,
    actorName: auth.actor.fullName,
  });

  const hasPending = initialWorkspace.payments.some(
    (p) => p.verificationStatus === "PENDING_CONFIRMATION"
  );
  const defaultTab: PaymentsTabKey = hasPending ? "pending" : "ledger";
  const rawTab = (sp.tab ?? defaultTab).toLowerCase() as PaymentsTabKey;
  const initialTab: PaymentsTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : defaultTab;

  return (
    <PaymentsWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
      initialOrderId={sp.orderId ?? null}
      initialPaymentId={sp.paymentId ?? null}
      initialPartyId={sp.partyId ?? null}
    />
  );
}
