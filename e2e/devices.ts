/**
 * Device matrix shared by `playwright.config.ts` (one project per entry) and
 * `scripts/screenshots.ts`. Sizes are CSS px of the layout viewport (browser
 * chrome already subtracted); `deviceScaleFactor` only changes the raster
 * size of screenshots. Sources and derivations are listed in
 * docs/development/mobile-and-devices.md.
 */
export interface DeviceSpec {
  /** Playwright project name. Lower case, no spaces. */
  name: string
  width: number
  height: number
  deviceScaleFactor: number
  /** Device emulation: viewport meta, touch events, mobile user agent. */
  isMobile: boolean
  hasTouch: boolean
  /** Which hardware this row stands in for. */
  represents: string
  /** Family bucket used by the spec to pick expectations. */
  kind: "phone" | "tablet" | "desktop" | "foldable"
  /**
   * `full` projects visit every audited route. `smoke` projects visit the
   * representative subset in `e2e/routes.ts` so the matrix can grow without
   * the run time doing the same.
   */
  coverage: "full" | "smoke"
}

export const deviceMatrix: DeviceSpec[] = [
  // Core matrix: one row per layout band the CSS has to hold.
  {
    name: "phone-small",
    width: 375,
    height: 667,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone SE (3rd gen), iPhone 8, small Androids",
    kind: "phone",
    coverage: "full",
  },
  {
    name: "phone",
    width: 393,
    height: 852,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone 15 / 16 Pro class, Pixel 8",
    kind: "phone",
    coverage: "full",
  },
  {
    name: "phone-large",
    width: 430,
    height: 932,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone 15 / 16 Pro Max, Plus models, large Androids",
    kind: "phone",
    coverage: "full",
  },
  {
    name: "tablet-portrait",
    width: 820,
    height: 1180,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    represents: "iPad (A16, 11th gen) portrait",
    kind: "tablet",
    coverage: "full",
  },
  {
    name: "tablet-landscape",
    width: 1180,
    height: 820,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    represents: "iPad (A16, 11th gen) landscape",
    kind: "tablet",
    coverage: "full",
  },
  {
    name: "laptop",
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    represents: "13 inch laptops, split-screen desktops",
    kind: "desktop",
    coverage: "full",
  },
  {
    name: "desktop",
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    represents: "Common desktop and external display size",
    kind: "desktop",
    coverage: "full",
  },

  // iPhone Duo (Safari 27.1 viewport numbers published by WebKit; large
  // viewport heights; DPR 3 derived from the App Store screenshot spec).
  {
    name: "iphone-duo-outer-portrait",
    width: 382,
    height: 618,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone Duo folded, outer display, portrait (svh 580)",
    kind: "foldable",
    coverage: "full",
  },
  {
    name: "iphone-duo-outer-landscape",
    width: 594,
    height: 406,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone Duo folded, outer display, landscape (svh 368)",
    kind: "foldable",
    coverage: "full",
  },
  {
    name: "iphone-duo-inner-portrait",
    width: 669,
    height: 902,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone Duo unfolded, inner display, portrait (svh 867)",
    kind: "foldable",
    coverage: "full",
  },
  {
    name: "iphone-duo-inner-landscape",
    width: 951,
    height: 620,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone Duo unfolded, inner display, landscape (svh 585)",
    kind: "foldable",
    coverage: "full",
  },
  {
    name: "iphone-duo-inner-splitview",
    width: 385,
    height: 609,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone Duo unfolded, one of two Split View windows",
    kind: "foldable",
    coverage: "smoke",
  },

  // Current phones and tablets from the research matrix (smoke coverage).
  {
    name: "galaxy-s26",
    width: 360,
    height: 780,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "Samsung Galaxy S26, the narrowest mainstream Android",
    kind: "phone",
    coverage: "smoke",
  },
  {
    name: "iphone-18-pro",
    width: 402,
    height: 874,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone 17, 17 Pro and 18 Pro",
    kind: "phone",
    coverage: "smoke",
  },
  {
    name: "iphone-18-pro-max",
    width: 440,
    height: 956,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    represents: "iPhone 17 Pro Max and 18 Pro Max",
    kind: "phone",
    coverage: "smoke",
  },
  {
    name: "ipad-mini",
    width: 744,
    height: 1133,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    represents: "iPad mini (A17 Pro) portrait",
    kind: "tablet",
    coverage: "smoke",
  },
  {
    name: "ipad-pro-13",
    width: 1032,
    height: 1376,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    represents: "iPad Pro 13 inch (M4 / M5) portrait",
    kind: "tablet",
    coverage: "smoke",
  },
  {
    name: "galaxy-z-fold7-inner",
    width: 984,
    height: 1092,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    represents: "Samsung Galaxy Z Fold 7 unfolded",
    kind: "foldable",
    coverage: "smoke",
  },
]

/** Breakpoint below which the sidebar is a drawer (see hooks/use-mobile.ts). */
export const SIDEBAR_DRAWER_BELOW = 768

/** Viewport sequence for the fold transition test: closed, open, rotate, close. */
export const DUO_FOLD_SEQUENCE = [
  { width: 382, height: 618 },
  { width: 669, height: 902 },
  { width: 951, height: 620 },
  { width: 382, height: 618 },
]

export function deviceByName(name: string): DeviceSpec {
  const spec = deviceMatrix.find((d) => d.name === name)
  if (!spec) throw new Error(`Unknown device "${name}"`)
  return spec
}
