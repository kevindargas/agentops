import { cn } from "cn"

import type { RepoProvider } from "@/lib/data/cicd"

/**
 * Simplified monochrome marks drawn for this kit (lucide no longer ships
 * brand icons). They inherit `currentColor`, so they follow the theme.
 */
function Mark({ provider }: { provider: RepoProvider }) {
  switch (provider) {
    case "GitHub":
      // Octocat silhouette reduced to a head with ears inside a disc.
      return (
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          fill="currentColor"
          d="M8 .9a7.1 7.1 0 0 0-2.25 13.84c.36.06.49-.15.49-.34v-1.2c-1.98.43-2.4-.95-2.4-.95-.32-.82-.79-1.04-.79-1.04-.65-.44.05-.43.05-.43.71.05 1.09.73 1.09.73.63 1.09 1.66.77 2.07.59.06-.46.25-.77.45-.95-1.58-.18-3.24-.79-3.24-3.51 0-.78.28-1.41.73-1.91-.07-.18-.32-.9.07-1.88 0 0 .6-.19 1.95.73a6.8 6.8 0 0 1 3.56 0c1.35-.92 1.95-.73 1.95-.73.39.98.14 1.7.07 1.88.45.5.73 1.13.73 1.91 0 2.73-1.66 3.33-3.25 3.5.26.22.48.65.48 1.31v1.95c0 .19.13.41.49.34A7.1 7.1 0 0 0 8 .9Z"
        />
      )
    case "GitLab":
      // Tanuki reduced to its outline: two ears and a pointed chin.
      return (
        <path
          fill="currentColor"
          d="M14.6 6.6 13 1.9a.45.45 0 0 0-.85 0l-1.1 3.4H4.95l-1.1-3.4a.45.45 0 0 0-.85 0L1.4 6.6a1.1 1.1 0 0 0 .4 1.23L8 12.5l6.2-4.67a1.1 1.1 0 0 0 .4-1.23Z"
          transform="translate(0 1.2)"
        />
      )
    case "Bitbucket":
      // Bucket: a trapezoid with a cut-out label.
      return (
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          fill="currentColor"
          d="M1.6 2.2a.5.5 0 0 0-.5.58l1.7 10.3c.06.38.39.66.78.66h8.9c.3 0 .54-.21.59-.5l1.7-10.46a.5.5 0 0 0-.5-.58H1.6Zm8.05 7.6h-3.2L5.6 5.9h4.8l-.75 3.9Z"
        />
      )
  }
}

/**
 * Source-control provider mark (GitHub, GitLab, Bitbucket). Monochrome and
 * `currentColor`; pair with the repo's `fullName` in mono.
 */
export function ProviderIcon({
  provider,
  className,
  decorative = false,
}: {
  provider: RepoProvider
  /** Size and colour; defaults to `size-3.5 text-muted-foreground`. */
  className?: string
  /** Hide from assistive tech when the provider name is written nearby. */
  decorative?: boolean
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : provider}
      className={cn("size-3.5 shrink-0 text-muted-foreground", className)}
    >
      <Mark provider={provider} />
    </svg>
  )
}
