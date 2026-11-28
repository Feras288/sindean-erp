import type { Metadata } from "next";
import { ReportsWorkspaceClient } from "@/components/reports/ReportsWorkspaceClient";
import type {
  DatePeriodPreset,
  ReportSectionKey,
  ReportsRoleKey,
} from "@/domain/reports/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getReportsWorkspace } from "@/lib/db/reports-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "التقارير والتحليلات وذكاء الأعمال | SINDEAN سنديان",
  description:
    "مركز التقارير التنفيذية والتحليلات الصناعية لمصنع سنديان لأبواب WPC — مراقبة الطلبات وزمن الدورة وأداء المحطات الخمس والجودة والمبيعات والمخزون والمنتجات.",
};

const VALID_ROLES = new Set<ReportsRoleKey>([
  "factory_manager",
  "production_manager",
  "finance_officer",
  "warehouse_manager",
  "sales_rep",
  "distributor",
  "customer",
]);

const VALID_SECTIONS = new Set<ReportSectionKey>([
  "overview",
  "orders",
  "cycle_time",
  "stations",
  "quality",
  "sales",
  "materials",
  "products",
]);

const VALID_PERIODS = new Set<DatePeriodPreset>([
  "today",
  "last_7d",
  "last_30d",
  "this_month",
  "last_month",
  "this_quarter",
  "this_year",
  "custom",
]);

interface ReportsPageProps {
  searchParams: Promise<{
    role?: string;
    section?: string;
    period?: string;
  }>;
}

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<ReportsRoleKey>({
    currentPath: "/reports",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const rawSection = (sp.section ?? "").toLowerCase() as ReportSectionKey;
  const initialSection: ReportSectionKey | undefined = VALID_SECTIONS.has(
    rawSection
  )
    ? rawSection
    : undefined;

  const rawPeriod = (sp.period ?? "last_30d").toLowerCase() as DatePeriodPreset;
  const initialPeriod: DatePeriodPreset = VALID_PERIODS.has(rawPeriod)
    ? rawPeriod
    : "last_30d";

  const initialWorkspace = await getReportsWorkspace(auth.effectiveRole);

  return (
    <ReportsWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialSection={initialSection}
      initialPeriod={initialPeriod}
    />
  );
}
