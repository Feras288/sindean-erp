import { NextResponse } from "next/server";
import type {
  OrdersFilterState,
  OrdersRoleKey,
  OrdersSortField,
  OrdersViewMode,
} from "@/domain/orders/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  createCustomSavedView,
  deleteCustomSavedView,
  OrdersDomainError,
  renameCustomSavedView,
  restoreDefaultSavedViews,
} from "@/lib/db/orders-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const auth = await resolveApiAuthContext(request, {
      internalOnly: true,
      allowedRoles: ["factory_manager", "production_manager", "coordinator", "sales_rep"],
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as {
      action?: "create" | "restore_defaults";
      nameAr?: string;
      ownerRole?: OrdersRoleKey;
      viewMode?: OrdersViewMode;
      filters?: Partial<OrdersFilterState>;
      sortBy?: OrdersSortField;
      sortDir?: "asc" | "desc";
    };

    if (body.action === "restore_defaults") {
      const views = await restoreDefaultSavedViews();
      return NextResponse.json(
        { views, messageAr: "تمت استعادة العروض الافتراضية الأساسية." },
        { status: 200 }
      );
    }

    const created = await createCustomSavedView({
      nameAr: body.nameAr ?? "",
      ownerRole: (auth.enforced ? auth.effectiveRole : body.ownerRole ?? "factory_manager") as OrdersRoleKey,
      viewMode: body.viewMode ?? "table",
      filters: body.filters ?? {},
      sortBy: body.sortBy ?? "orderCreatedAt",
      sortDir: body.sortDir ?? "desc",
    });

    return NextResponse.json(
      { view: created, messageAr: `تم حفظ العرض «${created.nameAr}» بنجاح.` },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof OrdersDomainError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    console.error("[POST /api/orders/views]", err);
    return NextResponse.json(
      { error: "تعذر حفظ العرض المخصص." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await resolveApiAuthContext(request, {
      internalOnly: true,
      allowedRoles: ["factory_manager", "production_manager", "coordinator", "sales_rep"],
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as { id?: string; nameAr?: string };
    if (!body.id || !body.nameAr) {
      return NextResponse.json(
        { error: "معرف العرض والاسم الجديد مطلوبان." },
        { status: 400 }
      );
    }
    const updated = await renameCustomSavedView(body.id, body.nameAr);
    return NextResponse.json(
      { view: updated, messageAr: `تمت إعادة تسمية العرض إلى «${updated.nameAr}».` },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof OrdersDomainError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "تعذر إعادة تسمية العرض المحفوظ." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await resolveApiAuthContext(request, {
      internalOnly: true,
      allowedRoles: ["factory_manager", "production_manager", "coordinator", "sales_rep"],
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "معرف العرض مطلوب." }, { status: 400 });
    }
    await deleteCustomSavedView(id);
    return NextResponse.json(
      { ok: true, messageAr: "تم حذف العرض المحفوظ." },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof OrdersDomainError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "تعذر حذف العرض المحفوظ." },
      { status: 500 }
    );
  }
}
