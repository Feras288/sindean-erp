import { redirect } from "next/navigation";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export default async function TrackingAliasRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string; demo?: string }>;
}) {
  const params = await searchParams;
  const sp = new URLSearchParams();
  if (params.t?.trim()) sp.set("t", params.t.trim());
  if (resolveDemoFlag(params.demo)) sp.set("demo", "1");
  const qs = sp.toString();
  redirect(qs ? `/track?${qs}` : "/track");
}
