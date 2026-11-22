/**
 * Captures the README screenshots into docs/screenshots/.
 *
 *   pnpm screenshots
 *   E2E_BASE_URL=http://localhost:4173/agentops pnpm screenshots
 *
 * Light theme, viewport-only captures (no full page), toaster hidden. Desktop
 * shots are 1440x900 at DPR 1, phone shots 393x852 at DPR 2, the tablet shot
 * 820x1180 at DPR 2 and the iPhone Duo shots use the Safari 27.1 viewport
 * numbers at DPR 2. Any PNG over the size budget is re-captured at DPR 1.
 * Runs on Node 22.18+ (type stripping), no build step.
 */
import { mkdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { chromium, type Browser } from "@playwright/test"

import { deviceByName, type DeviceSpec } from "../e2e/devices.ts"
import { hideToaster, prepareTheme, settle } from "../e2e/page-setup.ts"
import { routeUrl } from "../e2e/routes.ts"

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000"
const outDir = join(process.cwd(), "docs/screenshots")
const SIZE_BUDGET = 400 * 1024

interface Shot {
  file: string
  route: string
  device: DeviceSpec
  /** Override the matrix DPR for the capture. */
  dpr?: number
}

const desktop = deviceByName("desktop")
const phone = deviceByName("phone")
const tablet = deviceByName("tablet-portrait")
const duoOpen = deviceByName("iphone-duo-inner-portrait")
const duoClosed = deviceByName("iphone-duo-outer-portrait")

const desktopPages: Array<[string, string]> = [
  ["dashboard", "/dashboard"],
  ["fleet-overview", "/agentops"],
  ["traces", "/agentops/traces"],
  ["trace-detail", "/agentops/traces/tr_3f0000"],
  ["review-queue", "/agentops/reviews"],
  ["prompts", "/agentops/prompts"],
  ["playground", "/agentops/playground"],
  ["guardrails", "/agentops/guardrails"],
  ["evals", "/agentops/evals"],
  ["deployments", "/agentops/deployments"],
  ["costs", "/agentops/costs"],
  ["readiness", "/agentops/readiness"],
  ["incidents", "/itsm/incidents"],
]

const phonePages: Array<[string, string]> = [
  ["dashboard", "/dashboard"],
  ["traces", "/agentops/traces"],
  ["review-queue", "/agentops/reviews"],
  ["guardrails", "/agentops/guardrails"],
  ["readiness", "/agentops/readiness"],
  ["incidents", "/itsm/incidents"],
]

const shots: Shot[] = [
  ...desktopPages.map(([name, route]) => ({
    file: `${name}-desktop.png`,
    route,
    device: desktop,
  })),
  ...phonePages.map(([name, route]) => ({
    file: `${name}-phone.png`,
    route,
    device: phone,
    dpr: 2,
  })),
  { file: "dashboard-tablet.png", route: "/dashboard", device: tablet },
  {
    file: "dashboard-iphone-duo-unfolded.png",
    route: "/dashboard",
    device: duoOpen,
    dpr: 2,
  },
  {
    file: "dashboard-iphone-duo-folded.png",
    route: "/dashboard",
    device: duoClosed,
    dpr: 2,
  },
]

async function capture(browser: Browser, shot: Shot, dpr: number) {
  const context = await browser.newContext({
    viewport: { width: shot.device.width, height: shot.device.height },
    deviceScaleFactor: dpr,
    isMobile: shot.device.isMobile,
    hasTouch: shot.device.hasTouch,
    colorScheme: "light",
    locale: "en-US",
    timezoneId: "UTC",
  })
  const page = await context.newPage()
  await prepareTheme(page)
  await page.goto(routeUrl(baseURL, shot.route))
  await settle(page)
  await hideToaster(page)
  const path = join(outDir, shot.file)
  await page.screenshot({ path, fullPage: false, type: "png" })
  await context.close()
  return statSync(path).size
}

async function main() {
  mkdirSync(outDir, { recursive: true })
  const browser = await chromium.launch()
  const rows: Array<{ file: string; size: string; dpr: number }> = []
  try {
    for (const shot of shots) {
      let dpr = shot.dpr ?? shot.device.deviceScaleFactor
      let size = await capture(browser, shot, dpr)
      if (size > SIZE_BUDGET && dpr > 1) {
        dpr = 1
        size = await capture(browser, shot, dpr)
      }
      rows.push({ file: shot.file, size: `${Math.round(size / 1024)} KB`, dpr })
      console.log(
        `${shot.file.padEnd(40)} ${String(Math.round(size / 1024)).padStart(4)} KB  dpr ${dpr}`
      )
    }
  } finally {
    await browser.close()
  }
  const over = rows.filter((r) => parseInt(r.size) > SIZE_BUDGET / 1024)
  if (over.length) {
    console.warn(
      `Over budget even at DPR 1: ${over.map((r) => r.file).join(", ")}`
    )
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
