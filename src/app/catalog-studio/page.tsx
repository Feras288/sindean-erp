import type { Metadata } from "next";
import { CatalogStudioClient } from "@/components/catalog-studio/CatalogStudioClient";
import type {
  CatalogStudioRoleKey,
  CatalogStudioTabKey,
} from "@/domain/catalog-studio/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getCatalogStudioWorkspace } from "@/lib/db/catalog-studio-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الكتالوج والمنتجات وقواعد التصنيع | SINDEAN سنديان",
  description:
    "مركز إدارة الكتالوج الصناعي لمصنع سنديان لأبواب WPC: موديلات الأبواب، الألوان، الأقفال، الحلوق والبراويز، تعريفات المواد، قواعد BOM الآمنة، مسارات التصنيع الخمسة، ومصفوفة التوافق والإصدارات.",
};

const VALID_ROLES = new Set<CatalogStudioRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "distributor",
  "customer",
]);

const VALID_TABS = new Set<CatalogStudioTabKey>([
  "models",
  "finishes",
  "locks",
  "frames_trims",
  "materials",
]);

interface CatalogStudioPageProps {
  searchParams: Promise<{
    role?: string;
    tab?: string;
    model?: string;
    sandbox?: string;
  }>;
}

export default async function CatalogStudioPage({
  searchParams,
}: CatalogStudioPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<CatalogStudioRoleKey>({
    currentPath: "/catalog-studio",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const rawTab = (sp.tab ?? "models").toLowerCase() as CatalogStudioTabKey;
  const initialTab: CatalogStudioTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : "models";

  const initialWorkspace = await getCatalogStudioWorkspace(auth.effectiveRole);

  return (
    <CatalogStudioClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
      initialEditModelCode={sp.model ?? null}
      initialOpenSandbox={sp.sandbox === "1"}
    />
  );
}
