import { cn } from "cn"
import {
  BoxIcon,
  BrainCircuitIcon,
  ContainerIcon,
  PackageIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  ShipWheelIcon,
  type LucideIcon,
} from "lucide-react"

import { StateBadge, toneClasses } from "@/components/shared/status-badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  openVulnerabilityCounts,
  type Artifact,
  type ArtifactType,
} from "@/lib/data/cicd"
import { SegmentBar } from "@/features/cicd/kit"

import { openCount, severities, severitySegments } from "./selectors"

const typeIcon: Record<ArtifactType, LucideIcon> = {
  "Container image": ContainerIcon,
  "Model bundle": BrainCircuitIcon,
  "Helm chart": ShipWheelIcon,
  "npm package": PackageIcon,
  "Python wheel": BoxIcon,
}

/** Neutral square mark for an artifact type; colour is reserved for status. */
export function ArtifactTypeIcon({
  type,
  size = "md",
  className,
}: {
  type: ArtifactType
  size?: "sm" | "md" | "lg"
  className?: string
}) {
  const Icon = typeIcon[type]
  return (
    <span
      role="img"
      aria-label={type}
      title={type}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground",
        size === "sm" && "size-6 [&_svg]:size-3.5",
        size === "md" && "size-8 [&_svg]:size-4",
        size === "lg" && "size-10 rounded-lg [&_svg]:size-5",
        className
      )}
    >
      <Icon aria-hidden />
    </span>
  )
}

export function artifactTypeIcon(type: ArtifactType) {
  return typeIcon[type]
}

/**
 * Three pips for the SLSA build level. Level 2 is what the provenance gate
 * asks for, so anything below it reads as a warning.
 */
export function SlsaPips({
  level,
  className,
}: {
  level: 0 | 1 | 2 | 3
  className?: string
}) {
  const tone = level >= 2 ? "success" : level === 1 ? "warning" : "danger"
  return (
    <span
      role="img"
      aria-label={`SLSA build level ${level} of 3`}
      className={cn("inline-flex items-center gap-0.5", className)}
    >
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          aria-hidden
          className={cn(
            "h-2.5 w-1 rounded-[1px]",
            n <= level ? toneClasses[tone].dot : "bg-border"
          )}
        />
      ))}
    </span>
  )
}

/** Signature and provenance in one compact cell. */
export function SupplyChainCell({ artifact }: { artifact: Artifact }) {
  const Icon = artifact.signed ? ShieldCheckIcon : ShieldAlertIcon
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-sm text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            onClick={(e) => e.stopPropagation()}
          />
        }
      >
        <span
          className={cn(
            "inline-flex items-center gap-1 font-medium",
            artifact.signed ? "text-success-text" : "text-danger-text"
          )}
        >
          <Icon aria-hidden className="size-3.5" />
          {artifact.signed ? "Signed" : "Unsigned"}
        </span>
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <SlsaPips level={artifact.slsaLevel} />
          <span className="font-mono text-2xs">L{artifact.slsaLevel}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        <p className="font-medium">
          {artifact.signed ? "Signature verified" : "No signature"} · SLSA build
          level {artifact.slsaLevel}
        </p>
        <p className="text-background/70">
          {artifact.signer ??
            "Signed artifacts only: staging and production refuse this artifact."}
        </p>
        <p className="text-background/70">{artifact.builder}</p>
      </TooltipContent>
    </Tooltip>
  )
}

/** Open findings: severity bar over a one-line count. */
export function VulnerabilityCell({ artifact }: { artifact: Artifact }) {
  const counts = openVulnerabilityCounts(artifact)
  const open = openCount(artifact)
  const accepted = artifact.vulnerabilities.filter(
    (v) => v.status === "Accepted risk"
  ).length
  if (open === 0)
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheckIcon aria-hidden className="size-3.5 text-success" />
        {accepted > 0 ? `Clean · ${accepted} accepted` : "No open findings"}
      </span>
    )
  return (
    <div className="flex w-28 flex-col gap-1">
      <SegmentBar
        size="sm"
        segments={severitySegments(artifact)}
        ariaLabel="Open vulnerabilities"
      />
      <span className="truncate text-2xs text-muted-foreground tabular-nums">
        {severities
          .filter((s) => counts[s] > 0)
          .map((s) => `${counts[s]} ${s.toLowerCase()}`)
          .join(" · ")}
      </span>
    </div>
  )
}

export function QuarantineBadge({ size = "sm" }: { size?: "sm" | "default" }) {
  return <StateBadge state="Quarantined" size={size} />
}
