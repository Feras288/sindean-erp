import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginExperienceClient } from "@/components/auth/LoginExperienceClient";

vi.mock("next/navigation", () => ({
  usePathname: () => "/login",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

describe("SINDEAN Premium Login Screen (/login) UI & Interactions", () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  it("renders progressive WPC door visual stage, validates empty/bad formats, toggles password & opens forgot modal", async () => {
    const user = userEvent.setup();
    render(<LoginExperienceClient />);

    expect(screen.getByTestId("login-visual-stage")).toHaveTextContent(
      "كل باب، من الطلب إلى التسليم"
    );

    // Empty submit shows accessible validation errors
    await user.click(screen.getByTestId("login-submit-button"));
    expect(screen.getByTestId("login-identifier-error")).toBeInTheDocument();
    expect(screen.getByTestId("login-password-error")).toBeInTheDocument();

    // Invalid identifier format rejected cleanly
    await user.type(screen.getByTestId("login-identifier-input"), "bad-format");
    await user.type(screen.getByTestId("login-password-input"), "Demo@1234");
    await user.click(screen.getByTestId("login-submit-button"));
    expect(screen.getByTestId("login-identifier-error")).toBeInTheDocument();

    // Toggle password visibility preserves value
    const pwInput = screen.getByTestId("login-password-input");
    expect(pwInput).toHaveAttribute("type", "password");
    await user.click(screen.getByTestId("toggle-password-visibility"));
    expect(pwInput).toHaveAttribute("type", "text");
    expect(pwInput).toHaveValue("Demo@1234");

    // Forgot password modal opens and closes via button
    await user.click(screen.getByTestId("forgot-password-trigger"));
    expect(screen.getByTestId("forgot-password-modal")).toHaveTextContent(
      "تواصل مع مدير المصنع لإعادة تعيين كلمة المرور الخاصة بحسابك."
    );
    await user.click(screen.getByTestId("forgot-password-confirm"));
    expect(
      screen.queryByTestId("forgot-password-modal")
    ).not.toBeInTheDocument();
  });

  it("displays real countdown lockout banner on 429 and opens handoff modal on 7-role preview", async () => {
    const user = userEvent.setup();

    global.fetch = vi.fn(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/auth/login")) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: "ACCOUNT_LOCKED",
            message: "تم قفل تسجيل الدخول مؤقتاً لمدة 30 ثانية.",
            lockedUntil: new Date(Date.now() + 28_000).toISOString(),
            retryAfterSeconds: 28,
          }),
          { status: 429 }
        );
      }
      if (url.includes("/api/auth/demo-login")) {
        return new Response(
          JSON.stringify({
            ok: true,
            user: {
              id: "u-dist",
              email: "modern.doors@sindean.sa",
              fullName: "معرض الأبواب الحديثة — جدة",
              organization: "موزع معتمد — المنطقة الغربية",
              role: "distributor",
              roleTitle: { ar: "الموزع", en: "Authorized Distributor" },
              isDemoSession: true,
            },
            destination: {
              route: "/portal?role=distributor&demo=1",
              baseRoute: "/portal",
              screenCode: "20-portal",
              implemented: false,
              fallbackLiveRoute: "/catalog",
              fallbackLiveLabel: { ar: "كتالوج الموزعين", en: "Catalog" },
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ authenticated: false }), { status: 200 });
    }) as typeof fetch;

    render(<LoginExperienceClient />);

    await user.type(
      screen.getByTestId("login-identifier-input"),
      "0501000001"
    );
    await user.type(screen.getByTestId("login-password-input"), "WrongPass");
    await user.click(screen.getByTestId("login-submit-button"));

    await waitFor(() => {
      expect(screen.getByTestId("login-lockout-banner")).toBeInTheDocument();
    });
    expect(screen.getByTestId("login-submit-button")).toBeDisabled();

    // Select Distributor role in 7-role explorer and enter preview
    await user.selectOptions(screen.getByTestId("demo-role-select"), "distributor");
    await user.click(screen.getByTestId("demo-role-login-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("auth-handoff-modal")).toBeInTheDocument();
    });
    expect(screen.getByTestId("handoff-role-title")).toHaveTextContent("الموزع");
    expect(screen.getByTestId("handoff-target-route")).toHaveTextContent(
      "20-portal"
    );
  });
});
