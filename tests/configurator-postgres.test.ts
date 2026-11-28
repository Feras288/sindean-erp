import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as getBootstrap } from "@/app/api/configurator/bootstrap/route";
import { GET as getCustomers, POST as postCustomer } from "@/app/api/configurator/customers/route";
import { POST as postDraft, GET as getDrafts } from "@/app/api/configurator/drafts/route";
import {
  GET as getTemplates,
  POST as postTemplate,
  PATCH as patchTemplate,
  DELETE as deleteTemplate,
} from "@/app/api/configurator/templates/route";
import { prisma } from "@/lib/db/prisma";
import { CPQ_DEMO_SCENARIOS } from "@/domain/cpq/demo-scenarios";
import { DEFAULT_DOOR_CONFIG } from "@/domain/cpq/config";

describe("SINDEAN Configurator Production PostgreSQL APIs", () => {
  it("loads seeded customers (مؤسسة الريان للمقاولات), starter templates, and active draft via bootstrap", async () => {
    const req = new NextRequest("http://localhost:3000/api/configurator/bootstrap");
    const res = await getBootstrap(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.customers.length).toBeGreaterThanOrEqual(5);
    expect(
      data.customers.some((c: { name: string }) => c.name === "مؤسسة الريان للمقاولات")
    ).toBe(true);
    expect(data.templates.length).toBeGreaterThanOrEqual(3);
    expect(data.activeDraft).not.toBeNull();
  });

  it("validates Saudi mobile and persists a new customer to PostgreSQL", async () => {
    // Reject invalid mobile
    const badRes = await postCustomer(
      new NextRequest("http://localhost:3000/api/configurator/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "عميل اختباري",
          mobile: "12345",
          city: "الرياض",
          address: "حي النرجس",
        }),
      })
    );
    expect(badRes.status).toBe(400);

    // Create valid customer
    const uniqueName = `مؤسسة الاختبار الهندسي ${Date.now()}`;
    const okRes = await postCustomer(
      new NextRequest("http://localhost:3000/api/configurator/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: uniqueName,
          mobile: "0551122334",
          city: "الرياض",
          address: "حي الياسمين",
          segment: "contractor",
        }),
      })
    );
    expect(okRes.status).toBe(201);
    const created = await okRes.json();
    expect(created.customer.name).toBe(uniqueName);

    // Search via GET
    const searchRes = await getCustomers(
      new NextRequest(
        `http://localhost:3000/api/configurator/customers?q=${encodeURIComponent(uniqueName)}`
      )
    );
    const searchData = await searchRes.json();
    expect(searchData.customers.some((c: { id: string }) => c.id === created.customer.id)).toBe(true);

    // Cleanup test row
    await prisma.customerDirectory.delete({ where: { id: created.customer.id } });
  });

  it("saves drafts WITH blocking errors cleanly to PostgreSQL (Autosave & Draft Save invariant)", async () => {
    const dualErrorDraft = CPQ_DEMO_SCENARIOS.find(
      (s) => s.id === "dual_violation"
    )!.buildDraft("sales_rep");
    dualErrorDraft.draftId = `DFT-TEST-${Date.now()}`;

    const saveRes = await postDraft(
      new NextRequest("http://localhost:3000/api/configurator/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: dualErrorDraft, status: "DRAFT" }),
      })
    );
    expect(saveRes.status).toBe(200);
    const saved = await saveRes.json();
    expect(saved.draft.draftId).toBe(dualErrorDraft.draftId);
    expect(saved.draft.lines[0].configuration.openingWidthMm).toBe(1300);
    expect(saved.draft.lines[0].configuration.color).toBe("dark_walnut");

    // Verify retrieval
    const getRes = await getDrafts(
      new NextRequest(
        `http://localhost:3000/api/configurator/drafts?draft=${encodeURIComponent(dualErrorDraft.draftId)}`
      )
    );
    const fetched = await getRes.json();
    expect(fetched.activeDraft.draftId).toBe(dualErrorDraft.draftId);

    // Cleanup test row
    await prisma.configuratorDraft.delete({
      where: { draftCode: dualErrorDraft.draftId },
    });
  });

  it("supports full Door Template CRUD (create, list, rename, delete) in PostgreSQL", async () => {
    const tplName = `قالب اختبار ${Date.now()}`;
    const createRes = await postTemplate(
      new NextRequest("http://localhost:3000/api/configurator/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tplName,
          configuration: { ...DEFAULT_DOOR_CONFIG, openingWidthMm: 1000, model: "LINE-H" },
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const id = created.template.id as string;

    const listRes = await getTemplates(
      new NextRequest("http://localhost:3000/api/configurator/templates")
    );
    const listData = await listRes.json();
    expect(listData.templates.some((t: { id: string }) => t.id === id)).toBe(true);

    const renameRes = await patchTemplate(
      new NextRequest("http://localhost:3000/api/configurator/templates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name: `${tplName} محدث` }),
      })
    );
    expect(renameRes.status).toBe(200);
    const renamed = await renameRes.json();
    expect(renamed.template.name).toBe(`${tplName} محدث`);

    const delRes = await deleteTemplate(
      new NextRequest(`http://localhost:3000/api/configurator/templates?id=${id}`, {
        method: "DELETE",
      })
    );
    expect(delRes.status).toBe(200);
  });

  it("NEVER reuses or overwrites an already-SUBMITTED draftCode — auto-mints a fresh draftCode instead", async () => {
    const submittedCode = `DFT-SUB-LOCK-${Date.now()}`;
    const validDraft = CPQ_DEMO_SCENARIOS.find((s) => s.id === "valid_door")!.buildDraft(
      "coordinator"
    );
    validDraft.draftId = submittedCode;

    // Seed a SUBMITTED draft row
    await prisma.configuratorDraft.create({
      data: {
        draftCode: submittedCode,
        schemaVersion: "1.0.0",
        roleContext: "coordinator",
        linesJson: validDraft.lines as unknown as object,
        status: "SUBMITTED",
      },
    });

    // Bootstrap without explicit code MUST NOT return the submitted draft
    const bootRes = await getBootstrap(
      new NextRequest("http://localhost:3000/api/configurator/bootstrap")
    );
    const bootJson = await bootRes.json();
    expect(bootJson.activeDraft.draftId).not.toBe(submittedCode);

    // Attempting to save edits under that submitted draftCode MUST mint a brand-new draftCode!
    const saveRes = await postDraft(
      new NextRequest("http://localhost:3000/api/configurator/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: validDraft, status: "READY_FOR_REVIEW" }),
      })
    );
    expect(saveRes.status).toBe(200);
    const savedJson = await saveRes.json();
    expect(savedJson.draft.draftId).not.toBe(submittedCode);

    // Cleanup both rows
    await prisma.configuratorDraft.deleteMany({
      where: { draftCode: { in: [submittedCode, savedJson.draft.draftId] } },
    });
  });
});
