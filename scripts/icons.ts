/**
 * Renders public/favicon.svg into the PNG icons referenced by
 * public/manifest.webmanifest and the apple-touch-icon link.
 *
 *   pnpm icons
 *
 * - icon-192.png, icon-512.png: the favicon as drawn (rounded tile).
 * - maskable-512.png: full-bleed brand background with the glyph inside the
 *   80 percent safe zone, for launchers that apply their own mask.
 * - apple-touch-icon.png: 180x180 full-bleed; iOS rounds the corners itself.
 */
import { mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { chromium } from "@playwright/test"

const root = process.cwd()
const svg = readFileSync(join(root, "public/favicon.svg"), "utf8")
const outDir = join(root, "public/icons")
const background = svg.match(/fill="(#[0-9a-fA-F]{6})"/)?.[1] ?? "#2a5bd7"

function fullBleed(scale: number) {
  // Drop the rounded tile, paint the background edge to edge and shrink the
  // glyph towards the centre.
  const glyph = svg
    .replace(/<rect[^>]*\/>/, "")
    .replace(/<svg[^>]*>/, "")
    .replace("</svg>", "")
  const offset = (32 - 32 * scale) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <rect width="32" height="32" fill="${background}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">${glyph}</g>
</svg>`
}

const icons: Array<{ file: string; size: number; svg: string }> = [
  { file: "icon-192.png", size: 192, svg },
  { file: "icon-512.png", size: 512, svg },
  { file: "maskable-512.png", size: 512, svg: fullBleed(0.72) },
  { file: "apple-touch-icon.png", size: 180, svg: fullBleed(0.88) },
]

async function main() {
  mkdirSync(outDir, { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  for (const icon of icons) {
    await page.setViewportSize({ width: icon.size, height: icon.size })
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${icon.svg.replace(
        /width="32" height="32"/,
        `width="${icon.size}" height="${icon.size}" style="display:block"`
      )}</body></html>`
    )
    await page.screenshot({
      path: join(outDir, icon.file),
      omitBackground: true,
      clip: { x: 0, y: 0, width: icon.size, height: icon.size },
    })
    console.log(`${icon.file} ${icon.size}x${icon.size}`)
  }
  await browser.close()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
