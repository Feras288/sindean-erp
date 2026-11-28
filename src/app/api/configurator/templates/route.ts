import { NextRequest, NextResponse } from "next/server";
import type { DoorConfiguration } from "@/domain/cpq/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  createTemplateRecord,
  deleteTemplateRecord,
  listTemplates,
  renameTemplateRecord,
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

    const templates = await listTemplates();
    return NextResponse.json({ templates }, { status: 200 });
  } catch (error) {
    console.error("GET /api/configurator/templates failed:", error);
    return NextResponse.json(
      { error: "تعذر تحميل قوالب الأبواب." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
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

    const body = (await request.json()) as {
      name?: string;
      description?: string;
      configuration?: DoorConfiguration;
    };

    if (!body.configuration || typeof body.configuration !== "object") {
      return NextResponse.json(
        { error: "بيانات تكوين القالب غير مكتملة." },
        { status: 400 }
      );
    }

    const template = await createTemplateRecord({
      name: String(body.name ?? ""),
      description: body.description,
      configuration: body.configuration,
    });

    return NextResponse.json({ template }, { status: 201 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "تعذر حفظ القالب.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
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

    const body = (await request.json()) as { id?: string; name?: string };
    if (!body.id || !body.name) {
      return NextResponse.json(
        { error: "معرف القالب والاسم الجديد مطلوبان." },
        { status: 400 }
      );
    }
    const template = await renameTemplateRecord(body.id, body.name);
    return NextResponse.json({ template }, { status: 200 });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "تعذر إعادة تسمية القالب.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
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

    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "معرف القالب مطلوب للحذف." }, { status: 400 });
    }
    await deleteTemplateRecord(id);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("DELETE /api/configurator/templates failed:", error);
    return NextResponse.json({ error: "تعذر حذف القالب." }, { status: 400 });
  }
}
