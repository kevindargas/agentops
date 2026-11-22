# Mobile and devices

AgentOps is a desktop-first operations console that has to stay usable on a phone in a hallway and on a foldable at a desk. This page lists the breakpoints the layout actually uses, the device matrix the Playwright audit runs against, how safe areas and foldables are handled, and what intentionally stays dense on small screens.

## Breakpoints

Tailwind's default scale plus three app-specific steps. Every width is CSS px of the layout viewport.

| Step                | Width     | What changes                                                                                                                                                                                                                                                                   |
| ------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| phones              | below 640 | One column everywhere. `StatGrid` is two columns. Three-tile `MetricTile` rows stack (`min-[26rem]` restores three columns from 416 px). Side sheets are full width. Tab lists scroll sideways with a hidden scrollbar (`TabsList`).                                           |
| `40rem` (640, `sm`) | 640       | `.record-grid` becomes two columns (`minmax(0,1.6fr) minmax(15rem,1fr)`), chosen for the unfolded iPhone Duo at 669 px and small tablets. The review queue puts the pending list beside the item (`sm:grid-cols-[16rem_minmax(0,1fr)]`). `DetailList` grids go to two columns. |
| `md`                | 768       | The sidebar switches from a drawer (`Sheet`, `hooks/use-mobile.ts`) to the fixed sidebar. Breadcrumb ancestors appear. The header shows an icon-only search trigger.                                                                                                           |
| `lg`                | 1024      | Page padding grows to `p-6`. The header shows the full search field. The review item splits body and rubric (`lg:grid-cols-[1fr_20rem]`).                                                                                                                                      |
| `xl`                | 1280      | `.record-grid` gets its full `minmax(0,2fr) minmax(280px,1fr)` split. `StatGrid` reaches four to six columns. The review queue list widens to 22rem, the playground sidebar becomes sticky.                                                                                    |

Container queries carry the rest: `StatCard` scales its type at `@[220px]/card`, `DetailList` rows stack label over value below `@[18rem]/detail` (so ids such as `ses_21347` stop breaking mid-token in a narrow aside; mono values also use `break-all`), and the record insights panel goes two-up at `@md/insights`.

Heights use `dvh`, never `vh`: `100vh` on iOS equals the large viewport and leaves the bottom 38 to 40 px behind the collapsed tab bar. Dialogs and alert dialogs are capped at `max-h-[90dvh]` with `overflow-y-auto`.

## Device matrix

`e2e/devices.ts` is the single source for the Playwright projects and the screenshot script. Sizes are the CSS viewport; `DPR` is `deviceScaleFactor`. `full` projects visit every audited route, `smoke` projects visit the ten representative routes in `e2e/routes.ts`.

| Project                      | CSS px      | DPR | Stands in for                                      | Coverage |
| ---------------------------- | ----------- | --- | -------------------------------------------------- | -------- |
| `phone-small`                | 375 x 667   | 2   | iPhone SE (3rd gen), iPhone 8 class                | full     |
| `phone`                      | 393 x 852   | 3   | iPhone 15 / 16 Pro class, Pixel 8                  | full     |
| `phone-large`                | 430 x 932   | 3   | iPhone 15 / 16 Pro Max, Plus models                | full     |
| `tablet-portrait`            | 820 x 1180  | 2   | iPad (A16, 11th gen) portrait                      | full     |
| `tablet-landscape`           | 1180 x 820  | 2   | iPad (A16, 11th gen) landscape                     | full     |
| `laptop`                     | 1280 x 800  | 1   | 13 inch laptops, split-screen desktops             | full     |
| `desktop`                    | 1440 x 900  | 1   | Desktops and external displays                     | full     |
| `iphone-duo-outer-portrait`  | 382 x 618   | 3   | iPhone Duo folded, outer display (svh 580)         | full     |
| `iphone-duo-outer-landscape` | 594 x 406   | 3   | iPhone Duo folded, landscape (svh 368)             | full     |
| `iphone-duo-inner-portrait`  | 669 x 902   | 3   | iPhone Duo unfolded, portrait (svh 867)            | full     |
| `iphone-duo-inner-landscape` | 951 x 620   | 3   | iPhone Duo unfolded, landscape (svh 585)           | full     |
| `iphone-duo-inner-splitview` | 385 x 609   | 3   | One of two Split View windows on the inner display | smoke    |
| `galaxy-s26`                 | 360 x 780   | 3   | Samsung Galaxy S26, narrowest mainstream Android   | smoke    |
| `iphone-18-pro`              | 402 x 874   | 3   | iPhone 17, 17 Pro, 18 Pro                          | smoke    |
| `iphone-18-pro-max`          | 440 x 956   | 3   | iPhone 17 Pro Max, 18 Pro Max                      | smoke    |
| `ipad-mini`                  | 744 x 1133  | 2   | iPad mini (A17 Pro) portrait                       | smoke    |
| `ipad-pro-13`                | 1032 x 1376 | 2   | iPad Pro 13 inch (M4 / M5) portrait                | smoke    |
| `galaxy-z-fold7-inner`       | 984 x 1092  | 2   | Samsung Galaxy Z Fold 7 unfolded                   | smoke    |

Sources. The iPhone Duo viewport widths and the small and large viewport heights are the numbers Apple's WebKit team published for Safari 27.1 ("the viewport width in CSS pixels can range from 382 to 951"): outer 382 x 580/618 portrait and 594 x 368/406 landscape, inner 669 x 867/902 portrait and 951 x 585/620 landscape, Split View 385 x 571/609 (webkit.org/blog/18486/webkit-features-for-safari-27-1). Apple does not publish the Duo's `devicePixelRatio`; 3 is derived from the App Store Connect screenshot specification (2007 x 2853 for the inner display, which is exactly 669 x 951 at 3x) and should be confirmed in the Xcode 27.1 Device Hub simulator. Panel resolutions (outer 1398 x 2034, inner 1878 x 2670) are from apple.com/iphone-duo/specs. The iPhone 17 / 18 Pro, iPad and Galaxy rows are the viewports listed on yesviz.com and the Apple compare pages; the 18 Pro models share the 17 Pro panels. The projects use the large viewport heights; the small heights only matter for sticky chrome, which the audit covers through the overflow checks.

All projects run in Chromium. Playwright's WebKit build does not emulate iOS Safari's viewport behaviour, so the Duo rows exercise the layout at the right widths rather than the engine. Mobile and tablet projects set `isMobile` and `hasTouch`.

## Safe areas

The root layout sets `viewportFit: "cover"`, so the page extends under the Dynamic Island, the home indicator and, on iPhone Duo, the control strip on the side. `app/globals.css` adds the insets where they matter and nowhere else:

- `--header-height` includes `env(safe-area-inset-top)` and the site header pads by the same amount, so sticky offsets (`top-(--header-height)` on record toolbars) stay correct.
- Below `lg`, `#main-content`, the site header row and the record toolbar add the left and right insets to their horizontal padding and the bottom inset to the bottom padding. On a Duo in landscape the reserved strip is on the side, which is why all four edges are covered.
- Side sheets (including the sidebar drawer) pad top and bottom plus their own edge; the close button moves down with the top inset. Bottom sheets and drawers pad the bottom.
- Sonner toasts use `offset` and `mobileOffset` of `1rem + env(safe-area-inset-*)`.
- `touch-action: manipulation` on controls removes the double-tap delay, `-webkit-tap-highlight-color` is transparent, and on coarse pointers every shared `Button` gets an invisible hit area that reaches about 40 px. Anchored sections (`[id]`) get a `scroll-margin-top` of the header height plus one spacing step.

## Foldables

Safari 27.1 ships the Device Posture API and the Viewport Segments API behind feature flags that are off by default, and Playwright cannot emulate either. The layout therefore treats the unfolded widths as ordinary breakpoints and uses the segment APIs only as progressive enhancement:

- Normal breakpoints: at 669 px (inner display, portrait) records and the review queue are already two columns through the `40rem` step; at 951 px (inner, landscape) the sidebar is visible and the content area is 695 px wide, still two columns. At 382 px (outer display) and 385 px (Split View) everything is one column; nothing assumes a minimum of 390 px.
- Progressive enhancement: `components/layout/fold-aware.tsx` reads `window.viewport.segments` when a browser exposes it, sets `data-fold="vertical"` or `"horizontal"` on `<html>`, publishes `--hinge-left`, `--hinge-right` and `--hinge-width`, and gives every `[data-fold-grid]` its own left edge as `--fold-grid-left`. The CSS in the Foldables block of `app/globals.css` then sizes the first column to end at the hinge and puts the gap on the hinge; a parallel `@media (horizontal-viewport-segments: 2)` rule does the same with `env(viewport-segment-right 0 0)` and `env(viewport-segment-left 1 0)` for engines that expose the segments to CSS. `RecordLayout` and the review queue opt in with `data-fold-grid`.
- Unfolded portrait: the hinge is horizontal across the middle of a 669 x 902 viewport. Pages scroll, so content moves across it; the only chrome that could straddle it is the sticky record toolbar, which `@media (vertical-viewport-segments: 2)` makes static.
- The viewport resizes live when the device folds, without a reload. `e2e/responsive.spec.ts` has a fold transition test that loads a record at 382 x 618, resizes to 669 x 902, then 951 x 620 and back, and checks overflow, the sidebar mode and the record column count at each step.

## Running the audit

```bash
pnpm test:e2e                                   # against the dev server on :3000
pnpm test:e2e --project phone --project desktop # a subset of the matrix
pnpm build:static && pnpm preview:static        # then, in another shell:
E2E_BASE_URL=http://localhost:4173 pnpm test:e2e
```

`playwright.config.ts` has no `webServer` by default so the suite can point at whatever is running (`E2E_WEB_SERVER=dev` or `static` turns one on). CI (`.github/workflows/ci.yml`) builds the export with `NEXT_PUBLIC_BASE_PATH=/agentops`, serves it with `pnpm preview:static` and runs the suite with `E2E_BASE_URL=http://localhost:4173/agentops`; `e2e/routes.ts` joins the base path by hand so the sub-path survives. The dev server is the slowest target by far (each page is compiled on first visit and served unminified), so prefer the static export for the full matrix and the dev server for a few projects while fixing something.

Every page load waits for `networkidle`, then for `html[data-hydrated]` (set by `AppFrame` once React has hydrated, so URL-driven sheets and tabs are open) and for every Recharts container to have drawn, then for web fonts. The spec asserts per route and viewport: no horizontal page overflow, no element wider than the viewport unless an ancestor scrolls sideways, no console errors or failed same-origin requests, the sidebar is a drawer below 768 and visible above, and the title is set. Soft findings go to `e2e/report/` (gitignored): `tap-targets.json` lists visible controls under 40 x 40 CSS px split by inside and outside tables, `clipped.json` lists elements cut off by an `overflow-hidden` ancestor, `summary.json` has per-project counts and third-party request failures. The HTML report lands in `playwright-report/`.

Screenshots for the README come from `pnpm screenshots` (`scripts/screenshots.ts`): light theme, viewport only, toaster hidden, written to `docs/screenshots/` at the sizes listed in the script; any PNG over about 400 KB is re-captured at DPR 1. `pnpm icons` regenerates `public/icons/*.png` from `public/favicon.svg`.

## Desktop-first by design

Some surfaces stay dense on small screens because a stacked version would lose the information they exist to show. They degrade by scrolling, not by hiding:

- Dense tables (`DataTable`, the record related lists, environments and permissions matrices) scroll sideways inside their own container; the first column and the row actions stay in the table. Row checkboxes and per-row icon buttons are below 40 px and are reported, not failed, by the tap-target check.
- The change and schedule calendars, the guardrail coverage matrix, the readiness framework tables and the prompt diff keep a minimum width (`min-w-[44rem]` to `min-w-[56rem]`) and pan inside a scroll container.
- The trace waterfall keeps its time axis at `min-w-[36rem]` and pans.
- Charts keep their named heights (`CHART_HEIGHT`) and shrink horizontally; legends wrap.
- The header's 28 px icon buttons keep their size for density; the coarse-pointer hit area makes them about 40 px to the finger.
