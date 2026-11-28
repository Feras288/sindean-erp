import { CommercialOrderStatus, DoorUnitStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRoleDefinition } from "@/domain/auth/roles";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { prisma } from "@/lib/db/prisma";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve_order"),
    orderId: z.string().min(1),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("request_correction"),
    orderId: z.string().min(1),
    reason: z.string().trim().min(5, "يرجى توضيح سبب طلب التصحيح").max(400),
  }),
  z.object({
    action: z.literal("escalate_hold"),
    doorUnitId: z.string().min(1),
    directive: z.string().trim().min(5, "يرجى كتابة التوجيه التنفيذي").max(400),
    assignTo: z.string().trim().min(2).max(100).default("مدير الإنتاج"),
  }),
  z.object({
    action: z.literal("confirm_payment"),
    paymentId: z.string().min(1),
    receiptReference: z
      .string()
      .trim()
      .min(3, "مرجع إيصال الاستلام البنكي مطلوب")
      .max(80),
    receiptDate: z.string().trim().min(8, "تاريخ الاستلام مطلوب"),
  }),
  z.object({
    action: z.literal("request_restock"),
    materialId: z.string().min(1),
    requestedQty: z.coerce.number().positive("الكمية المطلوبة يجب أن تكون أكبر من صفر").max(50000),
  }),
]);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = actionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "VALIDATION_FAILED",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const auth = await resolveApiAuthContext(request, {
      internalOnly: true,
      allowedRoles: ["factory_manager", "production_manager", "finance_officer", "coordinator"],
      defaultRole: "factory_manager",
    });
    if (!auth.ok) return auth.response;

    const demoBlocked = guardDemoActionRequest(parsed.data.action);
    if (demoBlocked) return demoBlocked;

    const session = auth.actor.session;
    const actorName = session?.fullName ?? "م. عبدالكريم السديري";
    const actorRole = session
      ? resolveRoleDefinition(session.role).title.ar
      : "مدير المصنع";
    const data = parsed.data;

    if (data.action === "approve_order") {
      const order = await prisma.commercialOrder.findUnique({
        where: { id: data.orderId },
      });
      if (!order) {
        return NextResponse.json(
          { ok: false, error: "ORDER_NOT_FOUND" },
          { status: 404 }
        );
      }
      if (order.status !== CommercialOrderStatus.AWAITING_APPROVAL) {
        return NextResponse.json(
          {
            ok: false,
            error: "INVALID_STATE_TRANSITION",
            message: "لا يمكن اعتماد طلب ليس في حالة «بانتظار الاعتماد».",
          },
          { status: 409 }
        );
      }
      if (!order.specsComplete) {
        return NextResponse.json(
          {
            ok: false,
            error: "PRECONDITION_FAILED",
            message: `تعذر اعتماد الطلب ${order.orderCode} لعدم اكتمال شرط المواصفات: ${order.missingRequirements ?? "مواصفات ناقصة"}`,
          },
          { status: 400 }
        );
      }

      // Business rule: Approving transitions strictly to APPROVED (never skips directly to IN_PRODUCTION)
      await prisma.$transaction([
        prisma.commercialOrder.update({
          where: { id: order.id },
          data: {
            status: CommercialOrderStatus.APPROVED,
            approvedAt: new Date(),
            approvedBy: actorName,
            reviewNotes: data.note || order.reviewNotes,
          },
        }),
        prisma.factoryActivityLog.create({
          data: {
            eventType: "ORDER_APPROVED",
            titleAr: `اعتماد الطلب ${order.orderCode} (${order.totalDoors} باباً)`,
            descriptionAr: `تم اعتماد طلب ${order.customerName} وأصبح جاهزاً للإدراج في خطة الإنتاج.`,
            actorName,
            actorRole,
            orderCode: order.orderCode,
          },
        }),
      ]);

      return NextResponse.json(
        {
          ok: true,
          message: `تم اعتماد الطلب ${order.orderCode} بنجاح وتحويل حالته إلى «معتمد».`,
        },
        { status: 200 }
      );
    }

    if (data.action === "request_correction") {
      const order = await prisma.commercialOrder.findUnique({
        where: { id: data.orderId },
      });
      if (!order) {
        return NextResponse.json(
          { ok: false, error: "ORDER_NOT_FOUND" },
          { status: 404 }
        );
      }

      await prisma.$transaction([
        prisma.commercialOrder.update({
          where: { id: order.id },
          data: {
            status: CommercialOrderStatus.CORRECTION_REQUIRED,
            reviewNotes: data.reason,
          },
        }),
        prisma.factoryActivityLog.create({
          data: {
            eventType: "CORRECTION_REQUESTED",
            titleAr: `إرسال طلب تصحيح للطلب ${order.orderCode}`,
            descriptionAr: data.reason,
            actorName,
            actorRole,
            orderCode: order.orderCode,
          },
        }),
      ]);

      return NextResponse.json(
        {
          ok: true,
          message: `تم إرسال طلب التصحيح للطلب ${order.orderCode} وتحديث سجل النشاط.`,
        },
        { status: 200 }
      );
    }

    if (data.action === "escalate_hold") {
      const door = await prisma.doorUnit.findUnique({
        where: { id: data.doorUnitId },
        include: { order: true },
      });
      if (!door) {
        return NextResponse.json(
          { ok: false, error: "DOOR_NOT_FOUND" },
          { status: 404 }
        );
      }
      if (door.status !== DoorUnitStatus.ON_HOLD) {
        return NextResponse.json(
          {
            ok: false,
            error: "DOOR_NOT_ON_HOLD",
            message: "هذا الباب ليس في حالة توقف حالياً.",
          },
          { status: 409 }
        );
      }

      // Business rule: Manager logs directive & escalates to Production Manager without illegally bypassing production stations
      const directiveRecord = `[توجيه إلى ${data.assignTo}]: ${data.directive}`;
      await prisma.$transaction([
        prisma.doorUnit.update({
          where: { id: door.id },
          data: {
            holdResolutionNote: directiveRecord,
            lastActivityAt: new Date(),
          },
        }),
        prisma.factoryActivityLog.create({
          data: {
            eventType: "HOLD_ACTION",
            titleAr: `توجيه إداري لمعالجة توقف الباب ${door.doorCode}`,
            descriptionAr: directiveRecord,
            actorName,
            actorRole,
            orderCode: door.order.orderCode,
            doorCode: door.doorCode,
          },
        }),
      ]);

      return NextResponse.json(
        {
          ok: true,
          message: `تم تسجيل التوجيه وإحالة توقف الباب ${door.doorCode} إلى ${data.assignTo}.`,
        },
        { status: 200 }
      );
    }

    if (data.action === "confirm_payment") {
      const payment = await prisma.paymentCollection.findUnique({
        where: { id: data.paymentId },
        include: { order: true },
      });
      if (!payment) {
        return NextResponse.json(
          { ok: false, error: "PAYMENT_NOT_FOUND" },
          { status: 404 }
        );
      }
      if (payment.status === "CONFIRMED") {
        return NextResponse.json(
          {
            ok: false,
            error: "ALREADY_CONFIRMED",
            message: "تم تأكيد استلام هذه الدفعة مسبقاً.",
          },
          { status: 409 }
        );
      }

      const parsedDate = new Date(data.receiptDate);
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json(
          { ok: false, error: "INVALID_RECEIPT_DATE", message: "تاريخ الاستلام غير صالح." },
          { status: 400 }
        );
      }

      await prisma.$transaction([
        prisma.paymentCollection.update({
          where: { id: payment.id },
          data: {
            status: "CONFIRMED",
            confirmedAt: new Date(),
            confirmedBy: actorName,
            receiptReference: data.receiptReference,
            receiptDate: parsedDate,
          },
        }),
        prisma.factoryActivityLog.create({
          data: {
            eventType: "PAYMENT_CONFIRMED",
            titleAr: `تأكيد استلام الدفعة ${payment.collectionRef}`,
            descriptionAr: `تأكيد استلام مبلغ ${(payment.amountHalala / 100).toFixed(2)} ر.س بمرجع الإيصال ${data.receiptReference} للطلب ${payment.order.orderCode}.`,
            actorName,
            actorRole,
            orderCode: payment.order.orderCode,
          },
        }),
      ]);

      return NextResponse.json(
        {
          ok: true,
          message: `تم تأكيد استلام الدفعة ${payment.collectionRef} وتحديث مؤشر المبالغ المعلقة.`,
        },
        { status: 200 }
      );
    }

    // action === "request_restock"
    const material = await prisma.inventoryMaterial.findUnique({
      where: { id: data.materialId },
    });
    if (!material) {
      return NextResponse.json(
        { ok: false, error: "MATERIAL_NOT_FOUND" },
        { status: 404 }
      );
    }

    // Business rule: Requesting replenishment does NOT falsely mark currentStock as available!
    await prisma.$transaction([
      prisma.inventoryMaterial.update({
        where: { id: material.id },
        data: {
          reorderRequested: true,
          reorderRequestedAt: new Date(),
          reorderQtyRequested: data.requestedQty,
        },
      }),
      prisma.factoryActivityLog.create({
        data: {
          eventType: "STOCK_REORDER",
          titleAr: `تسجيل طلب إعادة توريد: ${material.nameAr}`,
          descriptionAr: `طلب توريد ${data.requestedQty} ${material.unitAr} (لا يُحتسب ضمن الرصيد المتوفر قبل الاستلام الفعلي بالمستودع).`,
          actorName,
          actorRole,
        },
      }),
    ]);

    return NextResponse.json(
      {
        ok: true,
        message: `تم تسجيل طلب إعادة التوريد لمادة «${material.nameAr}» (${data.requestedQty} ${material.unitAr}) دون تعديل الرصيد الحالي حتى الاستلام الفعلي.`,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("Dashboard action error:", err);
    return NextResponse.json(
      { ok: false, error: "DASHBOARD_ACTION_ERROR" },
      { status: 500 }
    );
  }
}
