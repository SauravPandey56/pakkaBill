import { defineConfig, devices } from "@playwright/test";
import { APP_URL } from "./tests/e2e/environment";

/** Runs against a production build (`npm run build` first), its own database and a local stand-in for Razorpay. */
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  outputDir: "test-results",
  fullyParallel: true,
  workers: 4,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { ...devices["Desktop Chrome"], baseURL: APP_URL, viewport: { width: 1280, height: 800 }, trace: "retain-on-failure" },
});
