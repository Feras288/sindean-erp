import { afterAll, describe, expect, it } from "vitest";
import { POST as authPost } from "@/app/api/admin/mes/auth/route";
import { POST as advancePost } from "@/app/api/admin/mes/batches/[id]/advance/route";
import { GET as dashboardGet } from "@/app/api/admin/mes/dashboard/route";
import { POST as convertRfqPost } from "@/app/api/admin/mes/rfqs/[id]/convert/route";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as rfqPost } from "@/app/api/rfq/route";
import { GET as trackGet } from "@/app/api/track/route";
import {
  MES_SESSION_COOKIE,
  createSignedSessionToken,
  getConfiguredAdminPin,
  verifySignedSessionToken,
} from "@/lib/auth/mes-session";
import { prisma } from "@/lib/db/prisma";

describe("SINDEAN PostgreSQL + Prisma + MES Integration", () => {
  const createdRfqRefs: string[] = [];
  const createdOrderNumbers: string[] = [];

  afterAll(async () => {
    if (createdOrderNumbers.length > 0) {
      await prisma.manufacturingOrder.deleteMany({
        where: { orderNumber: { in: createdOrderNumbers } },
      });
    }
    if (createdRfqRefs.length > 0) {
      await prisma.rfqRequest.deleteMany({
        where: { referenceId: { in: createdRfqRefs } },
      });
    }
    await prisma.$disconnect();
  });

  it("connects to PostgreSQL 16 via /api/health and verifies seeded catalog & MES batches", async () => {
    const res = await healthGet();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.database).toBe("connected");
    expect(json.catalogModels).toBe(6);
    expect(json.pricingTiers).toBe(4);
    expect(json.activeOrders).toBeGreaterThanOrEqual(4);
    expect(json.mesBatches).toBeGreaterThanOrEqual(4);
  });

  it("enforces HMAC operator authentication on /api/admin/mes/* routes", async () => {
    // Reject wrong PIN
    const badLogin = await authPost(
      new Request("http://localhost:3000/api/admin/mes/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "0000" }),
      })
    );
    expect(badLogin.status).toBe(401);

    // Reject unauthenticated dashboard request
    const unauthDash = await dashboardGet(
      new Request("http://localhost:3000/api/admin/mes/dashboard")
    );
    expect(unauthDash.status).toBe(401);

    // Accept valid configured PIN & verify signed token integrity
    const goodLogin = await authPost(
      new Request("http://localhost:3000/api/admin/mes/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pin: getConfiguredAdminPin(),
          operatorName: "م. راشد القحطاني",
        }),
      })
    );
    expect(goodLogin.status).toBe(200);

    const token = createSignedSessionToken("م. راشد القحطاني");
    expect(verifySignedSessionToken(token)?.operatorName).toBe(
      "م. راشد القحطاني"
    );
    expect(verifySignedSessionToken(`${token}tampered`)).toBeNull();

    const authDash = await dashboardGet(
      new Request("http://localhost:3000/api/admin/mes/dashboard", {
        headers: { cookie: `${MES_SESSION_COOKIE}=${encodeURIComponent(token)}` },
      })
    );
    const dashJson = await authDash.json();
    expect(authDash.status).toBe(200);
    expect(dashJson.ok).toBe(true);
    expect(dashJson.batches.length).toBeGreaterThanOrEqual(4);
  });

  it("looks up live seeded MES QR serial on /api/track and returns scannable SVG QR", async () => {
    const res = await trackGet(
      new Request("http://localhost:3000/api/track?code=SND-QR-2026-8841-A01")
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.tracking.orderNumber).toBe("SND-ORD-2026-0811");
    expect(json.tracking.batches[0].qrSvg).toContain("<svg");
    expect(json.tracking.batches[0].events.length).toBeGreaterThanOrEqual(4);

    const notFound = await trackGet(
      new Request("http://localhost:3000/api/track?code=SND-INVALID-9999")
    );
    expect(notFound.status).toBe(404);
  });

  it("completes full PostgreSQL ERP/MES lifecycle: RFQ -> Convert to Order -> Advance to INSTALLED -> Auto 15-Year Warranty", async () => {
    const token = createSignedSessionToken("م. نورة الدوسري");
    const authHeaders = {
      "Content-Type": "application/json",
      cookie: `${MES_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    };

    // 1. Submit live RFQ persisted to PostgreSQL
    const rfqRes = await rfqPost(
      new Request("http://localhost:3000/api/rfq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "م. طلال العنزي",
          companyName: "شركة طويق للإنشاءات",
          phone: "+966 55 777 8899",
          email: "talal@tuwaiq-build.sa",
          city: "الرياض",
          customerTrack: "contractor",
          estimatedQuantity: 70,
          doorModelId: "diriyah-cnc",
          includeInstallation: true,
          notes: "اختبار دورة التصنيع الكاملة MES",
        }),
      })
    );
    const rfqJson = await rfqRes.json();
    expect(rfqRes.status).toBe(201);
    expect(rfqJson.persistedToDb).toBe(true);
    createdRfqRefs.push(rfqJson.referenceId);

    const rfqDbRow = await prisma.rfqRequest.findUnique({
      where: { referenceId: rfqJson.referenceId },
    });
    expect(rfqDbRow).not.toBeNull();

    // 2. Convert RFQ to ManufacturingOrder + MesBatch
    const convertRes = await convertRfqPost(
      new Request(
        `http://localhost:3000/api/admin/mes/rfqs/${rfqDbRow!.id}/convert`,
        {
          method: "POST",
          headers: authHeaders,
        }
      ),
      { params: Promise.resolve({ id: rfqDbRow!.id }) }
    );
    const convertJson = await convertRes.json();
    expect(convertRes.status).toBe(201);
    expect(convertJson.orderNumber).toMatch(/^SND-ORD-\d{4}-\d{4}$/);
    expect(convertJson.qrSerial).toMatch(/^SND-QR-\d{4}-\d{4}-A01$/);
    createdOrderNumbers.push(convertJson.orderNumber);

    const createdBatch = await prisma.mesBatch.findUnique({
      where: { qrSerial: convertJson.qrSerial },
    });
    expect(createdBatch).not.toBeNull();

    // 3. Advance batch to LASER_QC then INSTALLED
    const qcRes = await advancePost(
      new Request(
        `http://localhost:3000/api/admin/mes/batches/${createdBatch!.id}/advance`,
        {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            targetStage: "LASER_QC",
            notesAr: "اجتياز الفحص الليزري بدقة ±0.10 مم",
            qcMetric: "Tolerance ±0.10mm",
            qcLaserPassed: true,
            qcDensityKgM3: 718,
            qcMoisturePct: 0.26,
          }),
        }
      ),
      { params: Promise.resolve({ id: createdBatch!.id }) }
    );
    expect(qcRes.status).toBe(200);

    const installRes = await advancePost(
      new Request(
        `http://localhost:3000/api/admin/mes/batches/${createdBatch!.id}/advance`,
        {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            targetStage: "INSTALLED",
            notesAr: "اكتمال التركيب في الموقع وتفعيل ضمان 15 سنة",
            qcMetric: "Signed Off",
          }),
        }
      ),
      { params: Promise.resolve({ id: createdBatch!.id }) }
    );
    const installJson = await installRes.json();
    expect(installRes.status).toBe(200);
    expect(installJson.batch.currentStage).toBe("INSTALLED");
    expect(installJson.batch.warrantyActivatedAt).not.toBeNull();
    expect(installJson.batch.warrantyExpiresAt).not.toBeNull();

    // 4. Verify live /api/track reflects INSTALLED + all 3 audit trail events
    const verifyTrackRes = await trackGet(
      new Request(
        `http://localhost:3000/api/track?code=${encodeURIComponent(convertJson.qrSerial)}`
      )
    );
    const verifyTrackJson = await verifyTrackRes.json();
    expect(verifyTrackRes.status).toBe(200);
    expect(verifyTrackJson.tracking.currentStage).toBe("INSTALLED");
    expect(verifyTrackJson.tracking.batches[0].events).toHaveLength(3);
    expect(verifyTrackJson.tracking.batches[0].qcDensityKgM3).toBe(718);
  });
});
