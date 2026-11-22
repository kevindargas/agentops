import type { MetadataRoute } from "next"

import { flatNavigation } from "@/config/nav"
import { siteConfig } from "@/config/site"
import { SAMPLE_IDS } from "@/scripts/warm-routes.mjs"

/**
 * Exported as `sitemap.xml`. Lists the root, every static nav route and one
 * sample record per dynamic route (the same ids the warm script and
 * `scripts/warm.test.ts` use). URLs are built from `siteConfig.url`, which
 * reads `NEXT_PUBLIC_SITE_URL` (the Pages workflow sets it to the deployed
 * origin plus base path), and carry a trailing slash in the static export
 * because `trailingSlash: true` writes `dashboard/index.html`.
 */
export const dynamic = "force-static"

const isStaticExport = process.env.STATIC_EXPORT === "1"
const slash = isStaticExport ? "/" : ""

function toUrl(path: string): string {
  const base = siteConfig.url.replace(/\/$/, "")
  return path === "/" ? `${base}/` : `${base}${path}${slash}`
}

export function sitemapPaths(): string[] {
  const navPaths = flatNavigation.map((item) => item.href.split("?")[0])
  const recordPaths = Object.entries(SAMPLE_IDS).map(
    ([parent, id]) => `${parent}/${id}`
  )
  return Array.from(new Set(["/", ...navPaths, ...recordPaths]))
}

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-11-10T00:00:00Z")
  return sitemapPaths().map((path) => ({
    url: toUrl(path),
    lastModified,
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" || path === "/dashboard" ? 1 : 0.7,
  }))
}
