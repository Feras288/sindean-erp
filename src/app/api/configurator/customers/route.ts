import { NextRequest, NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  createCustomerRecord,
  listCustomers,
} from "@/lib/db/configurator-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveApiAuthContext(request, {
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
    if (!auth.ok) return auth.response;

    if (
      auth.enforced &&
      (auth.actor.role === "distributor" || auth.actor.role === "customer")
    ) {
      return NextResponse.json({ customers: [] }, { status: 200 });
    }

    const search = request.nextUrl.searchParams.get("q") ?? undefined;
    const customers = await listCustomers(search);
    return NextResponse.json({ customers }, { status: 200 });
  } catch (error) {
    console.error("GET /api/configurator/customers failed:", error);
    return NextResponse.json(
      { error: "تعذر تحميل قائمة العملاء." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveApiAuthContext(request, {
      internalOnly: true,
      allowedRoles: [
        "factory_manager",
        "production_manager",
        "coordinator",
        "sales_rep",
      ],
      defaultRole: "coordinator",
    });
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as {
      name?: string;
      mobile?: string;
      city?: string;
      address?: string;
      segment?: string;
    };

    const customer = await createCustomerRecord({
      name: String(body.name ?? ""),
      mobile: String(body.mobile ?? ""),
      city: String(body.city ?? ""),
      address: String(body.address ?? ""),
      segment: body.segment,
    });

    return NextResponse.json({ customer }, { status: 201 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "تعذر إضافة العميل الجديد.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
