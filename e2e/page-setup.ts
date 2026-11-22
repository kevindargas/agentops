import type { Page } from "@playwright/test"

/**
 * Shared page preparation for the audit and the screenshot script: light
 * theme before first paint, reduced motion so transitions do not race the
 * assertions, and a wait for network idle plus web fonts.
 */
export async function prepareTheme(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("theme", "light")
    } catch {
      // Storage can be unavailable in private contexts; the default is light.
    }
  })
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" })
}

export async function settle(page: Page) {
  await page.waitForLoadState("domcontentloaded")
  await page.waitForLoadState("networkidle").catch(() => {})
  // `AppFrame` sets this once React has hydrated; without it the probe would
  // measure the server HTML (skeleton nav, empty chart boxes, closed sheets).
  await page
    .waitForSelector("html[data-hydrated]", {
      state: "attached",
      timeout: 20_000,
    })
    .catch(() => {})
  // Recharts draws after a ResizeObserver tick; wait until every container has a surface.
  await page
    .waitForFunction(
      () => {
        const containers = document.querySelectorAll(
          ".recharts-responsive-container"
        ).length
        const surfaces = document.querySelectorAll(".recharts-surface").length
        return containers === 0 || surfaces >= containers
      },
      null,
      { timeout: 10_000 }
    )
    .catch(() => {})
  await page.evaluate(() => document.fonts.ready).catch(() => {})
  // Base UI and Recharts measure on mount; give one frame for the layout.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => r(undefined)))
  )
}

/** Toasts are session noise in captures. */
export async function hideToaster(page: Page) {
  await page.addStyleTag({
    content: "[data-sonner-toaster]{display:none !important}",
  })
}
