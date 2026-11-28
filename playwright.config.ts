import fs from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

function detectSystemChromeChannel(): "chrome" | "msedge" | undefined {
  if (process.env.PLAYWRIGHT_USE_BUNDLED === "1") return undefined;
  if (process.platform === "win32") {
    if (fs.existsSync("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe")) {
      return "chrome";
    }
    if (
      fs.existsSync(
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
      )
    ) {
      return "msedge";
    }
  }
  return undefined;
}

const detectedChannel = detectSystemChromeChannel();

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 45_000,
  expect: {
    timeout: 12_000,
  },
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
  use: {
    baseURL: BASE_URL,
    locale: "ar-SA",
    timezoneId: "Asia/Riyadh",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...(detectedChannel ? { channel: detectedChannel } : {}),
  },
  projects: [
    {
      name: "desktop-chrome",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        ...(detectedChannel ? { channel: detectedChannel } : {}),
      },
    },
  ],
});
