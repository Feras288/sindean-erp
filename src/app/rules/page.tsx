import type { Metadata } from "next";
import { RulesStudioClient } from "@/components/rules-studio/RulesStudioClient";
import type {
  RulesStudioRoleKey,
  RulesStudioTabKey,
} from "@/domain/rules-studio/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getRulesStudioWorkspace } from "@/lib/db/rules-studio-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "محرر القواعد والمحطات | SINDEAN سنديان",
  description:
    "مركز إدارة القواعد التشغيلية ومحرك القواعد البصري دون كود، منطقة التجربة والاختبارات، مقارنة الإصدارات، وإعدادات محطات الإنتاج الخمس وسياسة الركود والجودة لمصنع سنديان.",
};

const VALID_ROLES = new Set<RulesStudioRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "station_worker",
  "distributor",
  "customer",
]);

const VALID_TABS = new Set<RulesStudioTabKey>([
  "rules",
  "sandbox_tests",
  "stations",
]);

interface RulesPageProps {
  searchParams: Promise<{
    role?: string;
    tab?: string;
  }>;
}

export default async function RulesStudioPage({ searchParams }: RulesPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<RulesStudioRoleKey>({
    currentPath: "/rules",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const rawTab = (sp.tab ?? "rules").toLowerCase() as RulesStudioTabKey;
  const initialTab: RulesStudioTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : "rules";

  const initialWorkspace = await getRulesStudioWorkspace(auth.effectiveRole);

  return (
    <RulesStudioClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
    />
  );
}
