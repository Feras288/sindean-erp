import type { Metadata } from "next";
import { notFound } from "next/navigation";
import React from "react";
import { MesAdminClient } from "@/components/admin/MesAdminClient";
import { isLegacyMesEnabled } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "لوحة إدارة التصنيع MES",
  description:
    "لوحة تحكم فريق مصنع سنديان لإدارة دفعات الإنتاج، تسجيل فحوصات الليزر SASO، وتحويل طلبات عروض الأسعار إلى أوامر تصنيع MES QR.",
  robots: { index: false, follow: false },
};

export default function MesAdminPage() {
  // P0-6: legacy shared-PIN console is unavailable in locked-down production.
  if (!isLegacyMesEnabled()) notFound();
  return <MesAdminClient />;
}
