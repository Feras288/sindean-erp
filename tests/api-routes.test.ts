import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as quotePost } from "@/app/api/pricing/quote/route";
import { POST as rfqPost } from "@/app/api/rfq/route";
import { prisma } from "@/lib/db/prisma";
import { clearRfqStoreForTests } from "@/lib/rfq-store";

describe("SINDEAN API Routes Integration", () => {
  beforeEach(() => {
    clearRfqStoreForTests();
  });

  afterAll(async () => {
    await prisma.rfqRequest
      .deleteMany({ where: { email: "fahad@afaq-najd.sa" } })
      .catch(() => {});
  });

  it("GET /api/health returns healthy factory platform metadata", async () => {
    const res = await healthGet();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.status).toBe("ok");
    expect(json.region).toBe("KSA");
    expect(json.catalogModels).toBe(6);
    expect(json.pricingTiers).toBe(4);
  });

  it("POST /api/pricing/quote calculates official B2B tiered quote", async () => {
    const req = new Request("http://localhost:3000/api/pricing/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doorId: "tuwaiq-frameless",
        quantity: 60,
        coreId: "acoustic-45",
        dimensionId: "100x220",
        frameId: "aluminum-concealed",
        includeInstallation: true,
        customerTrack: "contractor",
      }),
    });

    const res = await quotePost(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.quote.tier.id).toBe("contractors");
    expect(json.quote.discountPercentage).toBe(22);
    expect(json.quote.vatRate).toBe(0.15);
    expect(json.quote.grandTotalSar).toBeGreaterThan(json.quote.subtotalBeforeVatSar);
  });

  it("POST /api/pricing/quote rejects invalid payloads (400) and missing doors (404)", async () => {
    const badQtyReq = new Request("http://localhost:3000/api/pricing/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doorId: "najd-classic",
        quantity: 0,
      }),
    });
    const badQtyRes = await quotePost(badQtyReq);
    expect(badQtyRes.status).toBe(400);

    const missingDoorReq = new Request("http://localhost:3000/api/pricing/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doorId: "unknown-door-xyz",
        quantity: 10,
      }),
    });
    const missingDoorRes = await quotePost(missingDoorReq);
    expect(missingDoorRes.status).toBe(404);
  });

  it("POST /api/rfq creates a B2B reference record and detects distributor tier", async () => {
    const req = new Request("http://localhost:3000/api/rfq", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "م. فهد الدوسري",
        companyName: "شركة آفاق نجد للمقاولات",
        phone: "+966 55 123 4567",
        email: "fahad@afaq-najd.sa",
        city: "الرياض",
        customerTrack: "distributor",
        estimatedQuantity: 240,
        doorModelId: "sarawat-acoustic",
        includeInstallation: false,
      }),
    });

    const res = await rfqPost(req);
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.ok).toBe(true);
    expect(json.referenceId).toMatch(/^SND-RFQ-\d{4}-\d{4}$/);
    expect(json.tier.id).toBe("distributors");
    expect(json.tier.discountPercentage).toBe(31);
    expect(json.status).toBe("assigned_sales_engineer");
  });

  it("POST /api/rfq returns 400 with fieldErrors when email or phone is invalid", async () => {
    const req = new Request("http://localhost:3000/api/rfq", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "خالد",
        phone: "123",
        email: "not-an-email",
        city: "الرياض",
        customerTrack: "homeowner",
        estimatedQuantity: 5,
      }),
    });

    const res = await rfqPost(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toBe("VALIDATION_FAILED");
    expect(json.fieldErrors.email).toBeDefined();
    expect(json.fieldErrors.phone).toBeDefined();
  });
});
