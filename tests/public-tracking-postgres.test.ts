import { afterAll, describe, expect, it } from "vitest";
import { GET as publicTrackingGet } from "@/app/api/public-tracking/route";
import { POST as publicTrackingActionsPost } from "@/app/api/public-tracking/actions/route";
import { GET as unifiedTrackGet } from "@/app/api/track/route";
import { findForbiddenPublicTrackingKeys } from "@/domain/public-tracking/engine";
import type { PublicTrackingApiResponse } from "@/domain/public-tracking/types";
import { prisma } from "@/lib/db/prisma";

describe("SINDEAN Screen 21 — Public Order Tracking PostgreSQL & Security Integration", () => {
  const createdLiveLinkIds: string[] = [];

  afterAll(async () => {
    if (createdLiveLinkIds.length > 0) {
      await prisma.publicTrackingLink.deleteMany({
        where: { trackingLinkId: { in: createdLiveLinkIds } },
      });
    }
    await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DEMO_RESET" }),
      })
    );
    await prisma.$disconnect();
  });

  it("serves canonical ORD-2026-0042 live-reconciled with ProductionBoard (7/12 = 58.3%, MANUFACTURING) and zero financial/PII leaks (Scenarios 1, 2, 15, 16)", async () => {
    const res = await publicTrackingGet(
      new Request(
        "http://localhost:3000/api/public-tracking?t=DEMO-VALID-0042",
        { headers: { "x-tracking-client-key": "test-valid-0042" } }
      )
    );
    const json = (await res.json()) as PublicTrackingApiResponse;

    expect(res.status).toBe(200);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");

    expect(json.ok).toBe(true);
    expect(json.state).toBe("VALID");
    expect(json.demoCatalog).toBeUndefined(); // Demo catalog NEVER returned unless demo=1!
    expect(json.tracking).not.toBeNull();
    expect(json.tracking!.orderDisplayId).toBe("ORD-2026-0042");
    expect(json.tracking!.maskedCustomerName).toBe("مؤسسة الر... للمقاولات");
    expect(json.tracking!.overallStage).toBe("MANUFACTURING");
    expect(json.tracking!.totalDoors).toBe(12);
    expect(json.tracking!.readyDoors).toBe(7);
    expect(json.tracking!.readinessPct).toBe(58.3);

    const readyStage = json.tracking!.publicTimeline.find(
      (s) => s.stageCode === "READY"
    );
    expect(readyStage?.state).toBe("UPCOMING");

    const groupedSum = json.tracking!.publicDoorGroups.reduce(
      (acc, g) => acc + g.count,
      0
    );
    expect(groupedSum).toBe(12);

    // Strict privacy check
    expect(findForbiddenPublicTrackingKeys(json)).toEqual([]);
    const rawText = JSON.stringify(json);
    expect(rawText).not.toContain("2602450");
    expect(rawText).not.toContain("1602450");
    expect(rawText).not.toContain("مؤسسة الريان للمقاولات");
    expect(rawText).not.toContain("ماجد القحطاني");
    expect(rawText).not.toContain("خالد العتيبي");
    expect(rawText).not.toContain("DEMO-VALID-0042");
  });

  it("serves separate 7/3/2 demo order ORD-2026-0048 and enforces QC/readiness/delivery state transitions (Scenarios 5, 6, 7, 8, 9)", async () => {
    // 1. Verify initial 7/3/2 split
    const initialRes = await publicTrackingGet(
      new Request(
        "http://localhost:3000/api/public-tracking?t=DEMO-VALID-732&demo=1",
        { headers: { "x-tracking-client-key": "test-732" } }
      )
    );
    const initialJson = (await initialRes.json()) as PublicTrackingApiResponse;
    expect(initialRes.status).toBe(200);
    expect(initialJson.tracking!.orderDisplayId).toBe("ORD-2026-0048");
    expect(initialJson.tracking!.readyDoors).toBe(7);
    expect(initialJson.tracking!.totalDoors).toBe(12);
    expect(
      initialJson.tracking!.publicDoorGroups.map((g) => [g.groupId, g.count])
    ).toEqual([
      ["READY", 7],
      ["PACKAGING", 3],
      ["CUTTING", 2],
    ]);

    // 2. Attempting delivery while only 7/12 ready MUST fail
    const prematureDelivery = await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEMO_RECORD_DELIVERY",
          demoToken: "DEMO-VALID-732",
        }),
      })
    );
    expect(prematureDelivery.status).toBe(400);

    // 3. Advance 1 door through QC -> 8/12 ready, still MANUFACTURING
    const advRes = await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEMO_ADVANCE_DOOR_READY",
          demoToken: "DEMO-VALID-732",
        }),
      })
    );
    const advJson = (await advRes.json()) as {
      ok: boolean;
      response: PublicTrackingApiResponse;
    };
    expect(advRes.status).toBe(200);
    expect(advJson.response.tracking!.readyDoors).toBe(8);
    expect(advJson.response.tracking!.overallStage).toBe("MANUFACTURING");

    // 4. Complete all doors through QC -> READY (NOT DELIVERED automatically!)
    const readyRes = await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEMO_COMPLETE_ALL_READY",
          demoToken: "DEMO-VALID-732",
        }),
      })
    );
    const readyJson = (await readyRes.json()) as {
      ok: boolean;
      response: PublicTrackingApiResponse;
    };
    expect(readyRes.status).toBe(200);
    expect(readyJson.response.tracking!.readyDoors).toBe(12);
    expect(readyJson.response.tracking!.overallStage).toBe("READY");
    expect(
      readyJson.response.tracking!.publicTimeline.find(
        (s) => s.stageCode === "DELIVERED"
      )?.state
    ).toBe("UPCOMING");

    // 5. Record documented delivery -> DELIVERED (all 6 stages COMPLETED)
    const delRes = await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEMO_RECORD_DELIVERY",
          demoToken: "DEMO-VALID-732",
        }),
      })
    );
    const delJson = (await delRes.json()) as {
      ok: boolean;
      response: PublicTrackingApiResponse;
    };
    expect(delRes.status).toBe(200);
    expect(delJson.response.tracking!.overallStage).toBe("DELIVERED");
    expect(
      delJson.response.tracking!.publicTimeline.every(
        (s) => s.state === "COMPLETED"
      )
    ).toBe(true);
  });

  it("handles missing, expired, invalid, and orderId-tampered requests securely with zero order data leakage (Scenarios 11, 12, 13, 14)", async () => {
    // Missing token -> safe prompt, ZERO order data
    const missingRes = await publicTrackingGet(
      new Request("http://localhost:3000/api/public-tracking", {
        headers: { "x-tracking-client-key": "test-sec-1" },
      })
    );
    const missingJson = (await missingRes.json()) as PublicTrackingApiResponse;
    expect(missingJson.state).toBe("MISSING_TOKEN");
    expect(missingJson.tracking).toBeNull();
    expect(JSON.stringify(missingJson)).not.toContain("ORD-2026-0042");

    // Attempting orderId bypass WITHOUT token -> still MISSING_TOKEN!
    const bypassRes = await publicTrackingGet(
      new Request(
        "http://localhost:3000/api/public-tracking?orderId=ORD-2026-0042",
        { headers: { "x-tracking-client-key": "test-sec-2" } }
      )
    );
    const bypassJson = (await bypassRes.json()) as PublicTrackingApiResponse;
    expect(bypassJson.state).toBe("MISSING_TOKEN");
    expect(bypassJson.tracking).toBeNull();

    // Attempting orderId override WITH a valid token for ORD-2026-0051 -> MUST ignore orderId and return ORD-2026-0051!
    const tamperRes = await publicTrackingGet(
      new Request(
        "http://localhost:3000/api/public-tracking?t=DEMO-VALID-REVIEW&orderId=ORD-2026-0042",
        { headers: { "x-tracking-client-key": "test-sec-3" } }
      )
    );
    const tamperJson = (await tamperRes.json()) as PublicTrackingApiResponse;
    expect(tamperRes.status).toBe(200);
    expect(tamperJson.tracking!.orderDisplayId).toBe("ORD-2026-0051");
    expect(tamperJson.tracking!.overallStage).toBe("REVIEW");
    expect(tamperJson.tracking!.expectedReadyAt).toBeNull();

    // Expired token -> 410, ZERO order data
    const expiredRes = await publicTrackingGet(
      new Request("http://localhost:3000/api/public-tracking?t=DEMO-EXPIRED", {
        headers: { "x-tracking-client-key": "test-sec-4" },
      })
    );
    const expiredJson = (await expiredRes.json()) as PublicTrackingApiResponse;
    expect(expiredRes.status).toBe(410);
    expect(expiredJson.state).toBe("EXPIRED_TOKEN");
    expect(expiredJson.tracking).toBeNull();
    expect(JSON.stringify(expiredJson)).not.toContain("ORD-2026-0042");

    // Invalid token -> 404, ZERO order data
    const invalidRes = await publicTrackingGet(
      new Request("http://localhost:3000/api/public-tracking?t=DEMO-INVALID", {
        headers: { "x-tracking-client-key": "test-sec-5" },
      })
    );
    const invalidJson = (await invalidRes.json()) as PublicTrackingApiResponse;
    expect(invalidRes.status).toBe(404);
    expect(invalidJson.state).toBe("INVALID_TOKEN");
    expect(invalidJson.tracking).toBeNull();
    expect(JSON.stringify(invalidJson)).not.toContain("ORD-2026-0042");
  });

  it("enforces server-side RBAC on CSPRNG link issuance/revocation/renewal, stores only SHA-256 hashes, and preserves live links across demo resets", async () => {
    // External customer/distributor blocked with 403
    const forbidden = await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ISSUE_SECURE_LINK",
          role: "customer",
          orderCode: "ORD-2026-0042",
        }),
      })
    );
    expect(forbidden.status).toBe(403);

    // Authorized coordinator issues 192-bit CSPRNG token
    const issueRes = await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ISSUE_SECURE_LINK",
          role: "coordinator",
          orderCode: "ORD-2026-0042",
          ttlDays: 14,
          actorName: "أ. ريم الشهري",
        }),
      })
    );
    const issueJson = (await issueRes.json()) as {
      ok: boolean;
      trackingLinkId: string;
      token: string;
      entropyBits: number;
    };
    expect(issueRes.status).toBe(200);
    expect(issueJson.ok).toBe(true);
    expect(issueJson.entropyBits).toBeGreaterThanOrEqual(128);
    expect(issueJson.token).toMatch(/^snd_[A-Za-z0-9_-]{32}$/);
    createdLiveLinkIds.push(issueJson.trackingLinkId);

    // Verify DB does NOT store plaintext token
    const dbRow = await prisma.publicTrackingLink.findUnique({
      where: { trackingLinkId: issueJson.trackingLinkId },
    });
    expect(dbRow).not.toBeNull();
    expect(dbRow!.tokenHash).toHaveLength(64);
    expect(dbRow!.tokenHash).not.toBe(issueJson.token);
    expect(dbRow!.source).toBe("LIVE");

    // Live token works on BOTH /api/public-tracking and /api/track?t=...
    const liveCheck = await unifiedTrackGet(
      new Request(
        `http://localhost:3000/api/track?t=${encodeURIComponent(issueJson.token)}`
      )
    );
    const liveJson = (await liveCheck.json()) as PublicTrackingApiResponse;
    expect(liveCheck.status).toBe(200);
    expect(liveJson.tracking!.orderDisplayId).toBe("ORD-2026-0042");

    // Demo reset MUST preserve live link!
    const resetRes = await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DEMO_RESET" }),
      })
    );
    expect(resetRes.status).toBe(200);
    const stillAlive = await prisma.publicTrackingLink.findUnique({
      where: { trackingLinkId: issueJson.trackingLinkId },
    });
    expect(stillAlive).not.toBeNull();

    // Revoking immediately invalidates the link
    const revokeRes = await publicTrackingActionsPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVOKE_TRACKING_LINK",
          role: "factory_manager",
          trackingLinkId: issueJson.trackingLinkId,
        }),
      })
    );
    expect(revokeRes.status).toBe(200);

    const afterRevoke = await publicTrackingGet(
      new Request(
        `http://localhost:3000/api/public-tracking?t=${encodeURIComponent(issueJson.token)}`,
        { headers: { "x-tracking-client-key": "test-sec-revoked" } }
      )
    );
    const afterRevokeJson =
      (await afterRevoke.json()) as PublicTrackingApiResponse;
    expect(afterRevoke.status).toBe(404);
    expect(afterRevokeJson.tracking).toBeNull();
  });
});
