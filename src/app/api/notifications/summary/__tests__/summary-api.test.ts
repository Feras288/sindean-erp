import { describe, expect, it } from "vitest";
import { GET as summaryGet } from "../route";
import {
  PLATFORM_SESSION_COOKIE,
  signPlatformSession,
} from "@/lib/auth/session";

describe("GET /api/notifications/summary — Live Topbar Notifications & RBAC Scope", () => {
  it("returns scoped Screen 19 summary items for factory_manager preview without auth cookie", async () => {
    const res = await summaryGet(
      new Request(
        "http://localhost:3000/api/notifications/summary?role=factory_manager&limit=5"
      )
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.authenticated).toBe(false);
    expect(body.actingUser.roleId).toBe("factory_manager");
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items.length).toBeLessThanOrEqual(5);
    expect(typeof body.unreadCount).toBe("number");
  });

  it("enforces authenticated external distributor isolation and prevents escalating to internal roles via ?role=", async () => {
    const token = signPlatformSession({
      userId: "USR-DIST-001",
      email: "dealer@modern-doors.sa",
      fullName: "موزع الأبواب الحديثة",
      organization: "شركة الأبواب الحديثة للتجارة",
      role: "distributor",
      prismaRole: "DISTRIBUTOR",
      isDemoSession: false,
    });

    const res = await summaryGet(
      new Request(
        "http://localhost:3000/api/notifications/summary?role=factory_manager&limit=8",
        {
          headers: {
            cookie: `${PLATFORM_SESSION_COOKIE}=${token}`,
          },
        }
      )
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.authenticated).toBe(true);
    // Must stay locked to distributor — NEVER escalate to factory_manager!
    expect(body.actingUser.roleId).toBe("distributor");
  });
});
