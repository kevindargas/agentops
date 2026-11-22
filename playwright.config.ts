import { defineConfig } from "@playwright/test"

import { deviceMatrix } from "./e2e/devices"

/**
 * Responsive audit configuration.
 *
 * - `E2E_BASE_URL` points the run at a server. Default is the dev server on
 *   http://localhost:3000; CI uses the static preview at
 *   http://localhost:4173/agentops (note the base path, which `e2e/routes.ts`
 *   preserves when it builds URLs).
 * - No `webServer` by default so the suite can target whatever is running.
 *   Set `E2E_WEB_SERVER=dev` to let Playwright start `pnpm dev`, or
 *   `E2E_WEB_SERVER=static` to serve an existing `out/` export.
 * - One project per row of `e2e/devices.ts`. Run a subset with
 *   `pnpm test:e2e --project phone --project desktop`.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000"
const webServerMode = process.env.E2E_WEB_SERVER

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
    ["json", { outputFile: "e2e/report/results.json" }],
  ],
  outputDir: "test-results",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "light",
  },
  projects: deviceMatrix.map((d) => ({
    name: d.name,
    use: {
      browserName: "chromium" as const,
      viewport: { width: d.width, height: d.height },
      deviceScaleFactor: d.deviceScaleFactor,
      isMobile: d.isMobile,
      hasTouch: d.hasTouch,
    },
  })),
  webServer:
    webServerMode === "dev"
      ? {
          command: "pnpm dev",
          url: "http://localhost:3000/dashboard",
          reuseExistingServer: true,
          timeout: 120_000,
        }
      : webServerMode === "static"
        ? {
            command: "pnpm preview:static",
            url: baseURL.replace(/\/$/, "") + "/dashboard/",
            reuseExistingServer: true,
            timeout: 60_000,
          }
        : undefined,
})
