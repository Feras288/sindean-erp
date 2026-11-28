import { afterAll, describe, expect, it } from "vitest";
import { POST as demoLoginPost } from "@/app/api/auth/demo-login/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { SINDEAN_ROLE_KEYS } from "@/domain/auth/roles";
import {
  hashPassword,
  normalizeLoginIdentifier,
  verifyPassword,
} from "@/lib/auth/password";
import { PLATFORM_SESSION_COOKIE } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";

describe("SINDEAN Production Auth, RBAC & PostgreSQL Lockout", () => {
  const testLockoutEmail = "lockout-probe@sindean.sa";

  afterAll(async () => {
    await prisma.loginThrottle.deleteMany({
      where: {
        OR: [
          { key: { startsWith: testLockoutEmail } },
          { key: { startsWith: "+966501000004" } },
          { key: { startsWith: "khalid.otaibi@sindean.sa" } },
        ],
      },
    });
    await prisma.authAuditLog.deleteMany({
      where: {
        identifier: {
          in: [
            testLockoutEmail,
            "+966501000004",
            "khalid.otaibi@sindean.sa",
            "manager@sindean.sa",
          ],
        },
      },
    });
    await prisma.$disconnect();
  });

  it("validates and normalizes emails and local/international Saudi mobile numbers", () => {
    expect(normalizeLoginIdentifier("Manager@Sindean.SA")).toEqual({
      type: "email",
      normalized: "manager@sindean.sa",
    });
    expect(normalizeLoginIdentifier("0501000004")).toEqual({
      type: "phone",
      normalized: "+966501000004",
    });
    expect(normalizeLoginIdentifier("+966 50 100 0004")).toEqual({
      type: "phone",
      normalized: "+966501000004",
    });
    expect(normalizeLoginIdentifier("0401234567")).toBeNull();
    expect(normalizeLoginIdentifier("invalid-email")).toBeNull();
  });

  it("hashes and verifies passwords with per-user salt using scrypt", () => {
    const h1 = hashPassword("Demo@1234");
    const h2 = hashPassword("Demo@1234");
    expect(h1).not.toBe(h2);
    expect(verifyPassword("Demo@1234", h1)).toBe(true);
    expect(verifyPassword("WrongPass!", h1)).toBe(false);
  });

  it("authenticates real PostgreSQL user via Saudi mobile OR email and sets HttpOnly session", async () => {
    // Login via local Saudi mobile 0501000004 (Khalid Al-Otaibi, Sales Rep)
    const loginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "0501000004",
          password: "Demo@1234",
          remember: true,
        }),
      })
    );
    const loginJson = await loginRes.json();

    expect(loginRes.status).toBe(200);
    expect(loginJson.ok).toBe(true);
    expect(loginJson.user.fullName).toBe("خالد العتيبي");
    expect(loginJson.user.role).toBe("sales_rep");
    expect(loginJson.destination.route).toBe("/orders");

    const setCookie = loginRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${PLATFORM_SESSION_COOKIE}=`);
    expect(setCookie.toLowerCase()).toContain("httponly");

    const cookiePair = setCookie.split(";")[0]!;
    const meRes = await meGet(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { cookie: cookiePair },
      })
    );
    const meJson = await meRes.json();
    expect(meRes.status).toBe(200);
    expect(meJson.authenticated).toBe(true);
    expect(meJson.user.email).toBe("khalid.otaibi@sindean.sa");

    const logoutRes = await logoutPost(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: { cookie: cookiePair },
      })
    );
    expect(logoutRes.status).toBe(200);
  });

  it("enforces PostgreSQL 5-attempt / 30-second lockout without leaking account existence", async () => {
    await prisma.loginThrottle.deleteMany({
      where: { key: { startsWith: testLockoutEmail } },
    });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const res = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: testLockoutEmail,
            password: "WrongPassword123",
          }),
        })
      );
      const json = await res.json();
      expect(res.status).toBe(401);
      expect(json.error).toBe("INVALID_CREDENTIALS");
      expect(json.attemptsRemaining).toBe(5 - attempt);
    }

    // 5th consecutive failed attempt triggers real 30-second lockout (HTTP 429)
    const fifthRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: testLockoutEmail,
          password: "WrongPassword123",
        }),
      })
    );
    const fifthJson = await fifthRes.json();
    expect(fifthRes.status).toBe(429);
    expect(fifthJson.error).toBe("ACCOUNT_LOCKED");
    expect(fifthJson.lockedUntil).toBeTruthy();
    expect(fifthJson.retryAfterSeconds).toBeGreaterThanOrEqual(25);
  });

  it("supports stakeholder demo-role login across all 7 RBAC roles backed by PostgreSQL", async () => {
    for (const role of SINDEAN_ROLE_KEYS) {
      const res = await demoLoginPost(
        new Request("http://localhost:3000/api/auth/demo-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role }),
        })
      );
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.user.role).toBe(role);
      expect(json.user.isDemoSession).toBe(true);
      expect(json.destination.route).toContain(`role=${role}&demo=1`);
    }
  });
});
