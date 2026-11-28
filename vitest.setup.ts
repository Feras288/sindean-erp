import "@testing-library/jest-dom/vitest";

// Safety guard: ensure Vitest ALWAYS runs against isolated `sindean_erp_test`,
// never mutating the live `sindean_erp` factory database unless explicitly opted in.
if (
  process.env.DATABASE_URL &&
  process.env.SINDEAN_ALLOW_LIVE_DB_IN_TESTS !== "true"
) {
  try {
    const u = new URL(process.env.DATABASE_URL);
    if (u.pathname === "/sindean_erp") {
      u.pathname = "/sindean_erp_test";
      process.env.DATABASE_URL = u.toString();
    }
  } catch {
    // Ignore malformed URLs in pure unit tests
  }
}
