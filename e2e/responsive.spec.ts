import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test, expect, type Page } from "@playwright/test"

import {
  DUO_FOLD_SEQUENCE,
  SIDEBAR_DRAWER_BELOW,
  deviceByName,
} from "./devices"
import { auditRoutes, routeSlug, routeUrl, SMOKE_ROUTES } from "./routes"
import { prepareTheme, settle } from "./page-setup"

/**
 * Responsive audit: every route in `e2e/routes.ts` at every viewport in
 * `e2e/devices.ts`. Hard failures: horizontal page overflow, an element that
 * sticks out of the viewport without a scrolling ancestor, console errors,
 * failed same-origin requests, the sidebar in the wrong mode, a missing
 * title. Soft findings (tap targets under 40 CSS px, elements clipped by an
 * `overflow-hidden` ancestor, failed third-party requests) are written to
 * `e2e/report/*.json` by `e2e/global-teardown.ts`.
 */

const RAW_DIR = join(process.cwd(), "e2e/report/raw")
const MIN_TAP = 40

interface TapTarget {
  tag: string
  role: string | null
  text: string
  width: number
  height: number
  inTable: boolean
  path: string
}

interface Finding {
  path: string
  width: number
  left: number
  right: number
  reason: "page-overflow" | "clipped"
}

interface LayoutProbe {
  scrollWidth: number
  innerWidth: number
  overflow: Finding[]
  clipped: Finding[]
  tapTargets: TapTarget[]
  sidebarVisible: boolean
  drawerOpen: boolean
  triggerVisible: boolean
  title: string
}

/** Runs in the page. Keep it dependency free: it is serialised by Playwright. */
function probeLayout(minTap: number): LayoutProbe {
  const innerWidth = window.innerWidth
  const tolerance = 1

  function pathOf(el: Element) {
    const parts: string[] = []
    let node: Element | null = el
    while (node && node !== document.body && parts.length < 5) {
      const slot = node.getAttribute("data-slot")
      const id = node.id ? `#${node.id}` : ""
      const cls = slot
        ? `[${slot}]`
        : node.className && typeof node.className === "string"
          ? "." + node.className.trim().split(/\s+/).slice(0, 2).join(".")
          : ""
      parts.unshift(`${node.tagName.toLowerCase()}${id}${cls}`)
      node = node.parentElement
    }
    return parts.join(" > ")
  }

  function isVisible(el: Element, rect: DOMRect) {
    if (rect.width <= 0 || rect.height <= 0) return false
    const style = getComputedStyle(el)
    if (style.visibility === "hidden" || style.display === "none") return false
    if (style.opacity === "0") return false
    return true
  }

  function scrollingAncestor(el: Element): "scroll" | "clip" | null {
    let node = el.parentElement
    let result: "scroll" | "clip" | null = null
    while (node && node !== document.documentElement) {
      const ox = getComputedStyle(node).overflowX
      if (ox === "auto" || ox === "scroll") return "scroll"
      if (ox === "hidden" || ox === "clip") result = "clip"
      node = node.parentElement
    }
    return result
  }

  const overflow: Finding[] = []
  const clipped: Finding[] = []
  const all = Array.from(document.body.querySelectorAll<HTMLElement>("*"))
  for (const el of all) {
    if (el.closest("[data-sonner-toaster], script, style, svg *")) continue
    if (el.getAttribute("aria-hidden") === "true") continue
    const rect = el.getBoundingClientRect()
    if (!isVisible(el, rect)) continue
    // Entirely off screen on one side is an intentional off-canvas element.
    if (rect.right <= 0 || rect.left >= innerWidth) continue
    const outRight = rect.right > innerWidth + tolerance
    const outLeft = rect.left < -tolerance
    if (!outRight && !outLeft) continue
    const style = getComputedStyle(el)
    if (style.position === "fixed" && outLeft && !outRight) continue
    const anc = scrollingAncestor(el)
    const finding: Finding = {
      path: pathOf(el),
      width: Math.round(rect.width),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      reason: anc === "clip" ? "clipped" : "page-overflow",
    }
    if (anc === "scroll") continue
    if (anc === "clip") clipped.push(finding)
    else overflow.push(finding)
  }

  const tapTargets: TapTarget[] = []
  const interactive = document.body.querySelectorAll<HTMLElement>(
    "button, a[href], [role=button], input, select, textarea, [role=tab], [role=checkbox], [role=switch]"
  )
  for (const el of interactive) {
    if (el.closest("[data-sonner-toaster]")) continue
    const rect = el.getBoundingClientRect()
    if (!isVisible(el, rect)) continue
    if (rect.width >= minTap && rect.height >= minTap) continue
    // Inline links inside running text are exempt; the line is the target.
    if (el.tagName === "A" && el.closest("p, li, td, dd")) continue
    tapTargets.push({
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute("role"),
      text: (el.getAttribute("aria-label") || el.textContent || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 48),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      inTable: Boolean(
        el.closest(
          "table, [role=grid], [role=row], [data-slot=table], [data-slot=data-table-toolbar], [data-slot=data-table-pagination]"
        )
      ),
      path: pathOf(el),
    })
  }

  const container = document.querySelector<HTMLElement>(
    "[data-slot=sidebar-container]"
  )
  const containerRect = container?.getBoundingClientRect()
  const sidebarVisible = Boolean(
    container &&
    containerRect &&
    containerRect.width > 0 &&
    containerRect.right > 0 &&
    getComputedStyle(container).display !== "none"
  )
  const drawerOpen = Boolean(
    document.querySelector("[data-slot=sidebar][data-mobile=true]")
  )
  const trigger = document.querySelector<HTMLElement>(
    "[data-sidebar=trigger], [data-slot=sidebar-trigger]"
  )
  const triggerRect = trigger?.getBoundingClientRect()
  const triggerVisible = Boolean(
    triggerRect && triggerRect.width > 0 && triggerRect.height > 0
  )

  return {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth,
    overflow,
    clipped,
    tapTargets,
    sidebarVisible,
    drawerOpen,
    triggerVisible,
    title: document.title,
  }
}

interface Collected {
  consoleErrors: string[]
  pageErrors: string[]
  failedRequests: string[]
  externalFailures: string[]
}

function collectErrors(page: Page, origin: string): Collected {
  const out: Collected = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    externalFailures: [],
  }
  page.on("console", (msg) => {
    if (msg.type() !== "error") return
    const text = msg.text()
    out.consoleErrors.push(text)
  })
  page.on("pageerror", (err) => out.pageErrors.push(String(err)))
  page.on("requestfailed", (req) => {
    const failure = req.failure()?.errorText ?? ""
    // Aborted prefetches and navigations are not failures.
    if (failure.includes("ERR_ABORTED")) return
    const entry = `${req.method()} ${req.url()} (${failure})`
    if (req.url().startsWith(origin)) out.failedRequests.push(entry)
    else out.externalFailures.push(entry)
  })
  page.on("response", (res) => {
    if (res.status() < 400) return
    const entry = `${res.request().method()} ${res.url()} -> ${res.status()}`
    if (res.url().startsWith(origin)) out.failedRequests.push(entry)
    else out.externalFailures.push(entry)
  })
  return out
}

function writeRaw(name: string, data: unknown) {
  mkdirSync(RAW_DIR, { recursive: true })
  writeFileSync(join(RAW_DIR, `${name}.json`), JSON.stringify(data, null, 2))
}

const ALL_ROUTES = auditRoutes()

test.describe("responsive audit", () => {
  test.beforeEach(async ({ page }) => {
    await prepareTheme(page)
  })

  for (const route of ALL_ROUTES) {
    test(`${route}`, async ({ page, baseURL }, testInfo) => {
      const device = deviceByName(testInfo.project.name)
      test.skip(
        device.coverage === "smoke" && !SMOKE_ROUTES.includes(route),
        "smoke project"
      )
      const origin = new URL(baseURL!).origin
      const errors = collectErrors(page, origin)

      const response = await page.goto(routeUrl(baseURL!, route))
      expect(response?.ok(), `HTTP ${response?.status()} for ${route}`).toBe(
        true
      )
      await settle(page)

      const probe = await page.evaluate(probeLayout, MIN_TAP)

      writeRaw(`${testInfo.project.name}__${routeSlug(route)}`, {
        project: testInfo.project.name,
        route,
        viewport: { width: device.width, height: device.height },
        tapTargets: probe.tapTargets,
        clipped: probe.clipped,
        externalFailures: errors.externalFailures,
      })

      // (f) title
      expect(probe.title, "document.title").not.toBe("")
      expect(probe.title).toContain("AgentOps")

      // (a) no horizontal page overflow
      expect(
        probe.scrollWidth,
        `scrollWidth ${probe.scrollWidth} > innerWidth ${probe.innerWidth}`
      ).toBeLessThanOrEqual(probe.innerWidth + 1)

      // (b) no element sticks out of the viewport without a scroll container
      expect(
        probe.overflow,
        `elements wider than the viewport:\n${probe.overflow
          .map((f) => `  ${f.path} (${f.left}..${f.right}, w=${f.width})`)
          .join("\n")}`
      ).toEqual([])

      // (d) console and network
      expect(errors.pageErrors, "uncaught page errors").toEqual([])
      expect(errors.consoleErrors, "console errors").toEqual([])
      expect(errors.failedRequests, "failed same-origin requests").toEqual([])

      // (e) sidebar mode follows the md breakpoint
      if (device.width < SIDEBAR_DRAWER_BELOW) {
        expect(probe.sidebarVisible, "desktop sidebar on a phone").toBe(false)
        expect(probe.drawerOpen, "sidebar drawer open on load").toBe(false)
        expect(probe.triggerVisible, "sidebar trigger missing").toBe(true)
      } else {
        expect(probe.sidebarVisible, "sidebar hidden on a wide viewport").toBe(
          true
        )
      }

      // (c) tap targets are reported, not asserted
      const small = probe.tapTargets.filter((t) => !t.inTable)
      testInfo.annotations.push({
        type: "tap-targets",
        description: `${small.length} under ${MIN_TAP}px outside tables, ${probe.tapTargets.length - small.length} inside tables`,
      })
    })
  }
})

test.describe("fold transition", () => {
  test("layout survives closing, opening and rotating the Duo", async ({
    page,
    baseURL,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "iphone-duo-outer-portrait",
      "runs once, in the Duo outer project"
    )
    await prepareTheme(page)
    const origin = new URL(baseURL!).origin
    const errors = collectErrors(page, origin)
    await page.goto(routeUrl(baseURL!, "/agentops/traces/tr_3f0000"))
    await settle(page)

    for (const size of DUO_FOLD_SEQUENCE) {
      await page.setViewportSize(size)
      await settle(page)
      const probe = await page.evaluate(probeLayout, MIN_TAP)
      expect(
        probe.scrollWidth,
        `overflow at ${size.width}x${size.height}`
      ).toBeLessThanOrEqual(size.width + 1)
      expect(probe.overflow, `sticking out at ${size.width}`).toEqual([])
      if (size.width < SIDEBAR_DRAWER_BELOW) {
        expect(probe.sidebarVisible, `sidebar at ${size.width}`).toBe(false)
        expect(probe.triggerVisible, `trigger at ${size.width}`).toBe(true)
      } else {
        expect(probe.sidebarVisible, `sidebar at ${size.width}`).toBe(true)
      }
      // The record grid must switch between one and two columns live.
      const columns = await page
        .locator(".record-grid")
        .first()
        .evaluate(
          (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length
        )
      expect(columns, `record columns at ${size.width}`).toBe(
        size.width >= 640 ? 2 : 1
      )
    }
    expect(errors.pageErrors).toEqual([])
    expect(errors.consoleErrors).toEqual([])
  })
})
