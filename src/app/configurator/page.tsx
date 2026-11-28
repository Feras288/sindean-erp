import type { Metadata } from "next";
import { getConfiguratorBootstrap } from "@/lib/db/configurator-service";
import { requirePageAuth } from "@/lib/auth/page-guard";
import {
  isExternalActor,
  resolveCommercialDataScope,
} from "@/lib/auth/data-scope";
import type { CpqRoleContext } from "@/domain/cpq/types";
import { ConfiguratorClient } from "@/components/configurator/ConfiguratorClient";

export const metadata: Metadata = {
  // Root layout applies `%s | سنديان SINDEAN` automatically — keep clean without duplication
  title: "معالج تكوين وتصميم الأبواب CPQ",
  description:
    "الاستوديو الهندسي البصري لتكوين وتصميم أبواب WPC حسب الطلب مع الرسم الهندسي المباشر، التحقق الفوري، التسعير الديناميكي، وقائمة المواد BOM.",
};

export const dynamic = "force-dynamic";

function mapToCpqRoleContext(role: string): CpqRoleContext {
  if (role === "sales_rep") return "sales_rep";
  if (role === "distributor" || role === "customer") return "distributor";
  return "coordinator";
}

export default async function ConfiguratorPage({
  searchParams,
}: {
  searchParams: Promise<{
    role?: string;
    demo?: string;
    draft?: string;
    scenario?: string;
    step?: string;
    line?: string;
  }>;
}) {
  const params = await searchParams;
  const auth = await requirePageAuth({
    currentPath: "/configurator",
    requestedRole: params.role,
    allowedRoles: [
      "factory_manager",
      "production_manager",
      "coordinator",
      "sales_rep",
      "distributor",
      "customer",
    ],
    defaultRole: "coordinator",
  });

  // P0-1: SSR/RSC props are scoped to the caller's commercial account BEFORE serialization.
  const bootstrap = await getConfiguratorBootstrap(
    params.draft,
    resolveCommercialDataScope(auth.actor)
  );
  const roleContext = mapToCpqRoleContext(auth.effectiveRole);
  const isExternalStrict = isExternalActor(auth.actor);
  const parsedStep =
    params.step === "1"
      ? 1
      : params.step === "3"
        ? 3
        : params.step === "2"
          ? 2
          : params.scenario || params.draft
            ? 2
            : 1;

  return (
    <ConfiguratorClient
      initialCustomers={isExternalStrict ? [] : bootstrap.customers}
      initialTemplates={bootstrap.templates}
      initialDraft={bootstrap.activeDraft}
      initialRecentDrafts={bootstrap.recentDrafts}
      initialPublishedCatalog={bootstrap.publishedCatalog}
      initialPublishedRules={bootstrap.publishedRules}
      initialRole={roleContext}
      initialScenario={params.scenario}
      initialStep={parsedStep}
      initialLineId={params.line}
    />
  );
}
