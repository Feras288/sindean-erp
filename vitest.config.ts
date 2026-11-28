import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

function parseDotEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return out;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function resolveIsolatedTestEnv(): Record<string, string> {
  const baseEnv = parseDotEnvFile(path.resolve(__dirname, ".env"));
  const testEnv = parseDotEnvFile(path.resolve(__dirname, ".env.test"));
  const merged = { ...baseEnv, ...testEnv };

  if (
    merged.DATABASE_URL &&
    process.env.SINDEAN_ALLOW_LIVE_DB_IN_TESTS !== "true"
  ) {
    try {
      const u = new URL(merged.DATABASE_URL);
      if (u.pathname === "/sindean_erp") {
        u.pathname = "/sindean_erp_test";
        merged.DATABASE_URL = u.toString();
      }
    } catch {
      // Keep original if unparseable
    }
  }

  return merged;
}

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    testTimeout: 15000,
    fileParallelism: false,
    env: resolveIsolatedTestEnv(),
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "tests/**/*.{test,spec}.{ts,tsx}"],
    css: false,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
