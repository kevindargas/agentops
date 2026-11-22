import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import { cn } from "cn"

import "./globals.css"
import { AiProvider } from "@/components/ai/ai-provider"
import { CustomizerProvider } from "@/components/theme/customizer-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { siteConfig } from "@/config/site"
import { themeInitScript } from "@/lib/theme-presets"

/**
 * Static assets under `public/` are not prefixed by Next when the app is
 * served from a sub-path (GitHub Pages), so the metadata icons carry the base
 * path themselves. Empty in server mode and locally.
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ""

const fontSans = Geist({ subsets: ["latin"], variable: "--font-sans" })
const fontMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" })

/**
 * Brand swap points: `siteConfig` (name, description, keywords, author, url,
 * ogImage), `public/favicon.svg`, `app/favicon.ico`, `public/icons/*` and
 * `public/manifest.webmanifest`. `metadataBase` comes from `siteConfig.url`,
 * which reads `NEXT_PUBLIC_SITE_URL` (set to the Pages URL in the deploy
 * workflow). The social image is served from the repository so it works on
 * every host, including the GitHub Pages sub-path.
 */
export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name}: AI agent operations console`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  keywords: [...siteConfig.keywords],
  authors: [{ name: siteConfig.author.name, url: siteConfig.author.url }],
  creator: siteConfig.author.name,
  publisher: siteConfig.author.name,
  category: "technology",
  referrer: "origin-when-cross-origin",
  // No `alternates.canonical` here: a value in the root layout is inherited by
  // every page and would declare the root as canonical for all 400+ routes.
  // Set it per page (resolved against `metadataBase`) if you need one.
  manifest: `${basePath}/manifest.webmanifest`,
  appleWebApp: {
    capable: true,
    title: siteConfig.name,
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: `${basePath}/favicon.svg`, type: "image/svg+xml" },
      { url: `${basePath}/favicon.ico`, sizes: "any" },
    ],
    apple: `${basePath}/icons/apple-touch-icon.png`,
  },
  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    title: `${siteConfig.name}: AI agent operations console`,
    description: siteConfig.tagline,
    url: siteConfig.url,
    locale: "en_US",
    images: [
      {
        url: siteConfig.ogImage.url,
        width: siteConfig.ogImage.width,
        height: siteConfig.ogImage.height,
        alt: siteConfig.ogImage.alt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteConfig.name}: AI agent operations console`,
    description: siteConfig.tagline,
    images: [siteConfig.ogImage.url],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
}

/**
 * `themeColor` matches `--background` of the Nova preset (`app/globals.css`
 * `:root` and `.dark`) so the browser chrome blends with the page.
 * `viewportFit: "cover"` lets the shell draw under notches and home
 * indicators; pair it with `env(safe-area-inset-*)` padding on every edge.
 */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfdfe" },
    { media: "(prefers-color-scheme: dark)", color: "#080a0c" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

/**
 * Structured data for search engines. One graph with the application (what a
 * visitor can open) and the source code (what a developer can clone). Rendered
 * in the body as JSON-LD; `<` is escaped so the payload can never close the
 * script tag.
 */
const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "@id": `${siteConfig.url}/#app`,
      name: siteConfig.name,
      description: siteConfig.description,
      url: siteConfig.url,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Any (web browser)",
      browserRequirements:
        "Requires JavaScript. Evergreen Chrome, Edge, Firefox or Safari.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      license: "https://opensource.org/license/mit",
      author: {
        "@type": "Person",
        name: siteConfig.author.name,
        url: siteConfig.author.url,
      },
      screenshot: siteConfig.ogImage.url,
      keywords: siteConfig.keywords.join(", "),
    },
    {
      "@type": "SoftwareSourceCode",
      "@id": `${siteConfig.repository}#source`,
      name: siteConfig.name,
      description: siteConfig.description,
      url: siteConfig.url,
      codeRepository: siteConfig.repository,
      programmingLanguage: "TypeScript",
      runtimePlatform: "Node.js 20, Next.js 16, React 19",
      license: "https://opensource.org/license/mit",
      author: {
        "@type": "Person",
        name: siteConfig.author.name,
        url: siteConfig.author.url,
      },
      keywords: siteConfig.keywords.join(", "),
    },
  ],
}

const structuredDataJson = JSON.stringify(structuredData).replace(
  /</g,
  "\\u003c"
)

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased",
        fontSans.variable,
        fontMono.variable,
        "font-sans"
      )}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-svh bg-background text-foreground">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: structuredDataJson }}
        />
        <ThemeProvider>
          <CustomizerProvider>
            <TooltipProvider>
              <AiProvider>{children}</AiProvider>
            </TooltipProvider>
          </CustomizerProvider>
          <Toaster position="bottom-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  )
}
