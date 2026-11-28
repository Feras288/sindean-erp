import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_WIDGET_ORDER } from "@/domain/dashboard/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";

const preferencesSchema = z.object({
  cardOrder: z.array(
    z.enum([
      "decisions",
      "production_flow",
      "delayed_doors",
      "inventory_alerts",
      "activity_timeline",
    ])
  ),
  hiddenCards: z.array(
    z.enum([
      "decisions",
      "production_flow",
      "delayed_doors",
      "inventory_alerts",
      "activity_timeline",
    ])
  ),
  theme: z.enum(["light", "dark"]),
});

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const parsed = preferencesSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "INVALID_PREFERENCES_PAYLOAD" },
        { status: 400 }
      );
    }

    const auth = await resolveApiAuthContext(request, {
      internalOnly: true,
      allowedRoles: [
        "factory_manager",
        "production_manager",
        "coordinator",
        "sales_rep",
        "finance_officer",
        "warehouse_officer",
        "quality_inspector",
      ],
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const userId = auth.actor.userId ?? "default_factory_manager";

    const uniqueOrder = [
      ...new Set(parsed.data.cardOrder),
      ...DEFAULT_WIDGET_ORDER.filter((id) => !parsed.data.cardOrder.includes(id)),
    ];

    await prisma.dashboardPreference.upsert({
      where: { userId },
      create: {
        userId,
        cardOrderJson: uniqueOrder,
        hiddenCardsJson: parsed.data.hiddenCards,
        theme: parsed.data.theme,
      },
      update: {
        cardOrderJson: uniqueOrder,
        hiddenCardsJson: parsed.data.hiddenCards,
        theme: parsed.data.theme,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        preferences: {
          cardOrder: uniqueOrder,
          hiddenCards: parsed.data.hiddenCards,
          theme: parsed.data.theme,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("Dashboard preferences save error:", err);
    return NextResponse.json(
      { ok: false, error: "PREFERENCES_SAVE_ERROR" },
      { status: 500 }
    );
  }
}
