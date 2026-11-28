import type { Metadata } from "next";
import React from "react";
import { MesAdminClient } from "@/components/admin/MesAdminClient";

export const metadata: Metadata = {
  title: "لوحة إدارة التصنيع MES",
  description:
    "لوحة تحكم فريق مصنع سنديان لإدارة دفعات الإنتاج، تسجيل فحوصات الليزر SASO، وتحويل طلبات عروض الأسعار إلى أوامر تصنيع MES QR.",
};

export default function MesAdminPage() {
  return <MesAdminClient />;
}
