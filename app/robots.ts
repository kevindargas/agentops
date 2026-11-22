import type { MetadataRoute } from "next"

import { siteConfig } from "@/config/site"

/**
 * Exported as `robots.txt` at the app root. Crawlers only honour robots.txt at
 * the origin root, so on GitHub Pages (`/agentops/robots.txt`) this file is
 * informational and the `Sitemap:` line is what matters; on a custom domain or
 * Vercel it is served from `/robots.txt` and applies as written.
 */
export const dynamic = "force-static"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${siteConfig.url}/sitemap.xml`,
  }
}
