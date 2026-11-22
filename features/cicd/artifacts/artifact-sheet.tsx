"use client"

import * as React from "react"
import { cn } from "cn"
import { ArchiveRestoreIcon, ShieldBanIcon, Trash2Icon } from "lucide-react"

import { CountPill } from "@/components/shared/count-pill"
import { EmptyState } from "@/components/shared/empty-state"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  openVulnerabilityCounts,
  type Artifact,
  type CicdDeployment,
  type CicdEnvironment,
  type PipelineRun,
} from "@/lib/data/cicd"
import { formatBytes } from "@/lib/format"
import { MonoTag, TimeAgo, shortDigest } from "@/features/cicd/kit"

import { ArtifactOverview } from "./artifact-overview"
import { ArtifactSbom } from "./artifact-sbom"
import { ArtifactUsage } from "./artifact-usage"
import { ArtifactVulnerabilities } from "./artifact-vulnerabilities"
import { artifactRegistry, artifactShortName, openCount } from "./selectors"
import { ArtifactTypeIcon, QuarantineBadge, SupplyChainCell } from "./shared"

export const artifactViews = [
  "overview",
  "vulnerabilities",
  "sbom",
  "usage",
] as const
export type ArtifactView = (typeof artifactViews)[number]

export function isArtifactView(v: string | null): v is ArtifactView {
  return artifactViews.includes(v as ArtifactView)
}

/**
 * Detail sheet for one artifact, driven by `?artifact=<art-id>`; the open tab
 * is `?view=`. Artifacts have no record route, so this is where they are read
 * and acted on.
 */
export function ArtifactSheet({
  open,
  artifact,
  missingId,
  view,
  onViewChange,
  onClose,
  artifacts,
  runs,
  environments,
  deployments,
  frozenEnvIds,
  onQuarantine,
  onRelease,
  onDelete,
}: {
  open: boolean
  artifact?: Artifact
  /** The `?artifact=` value when nothing in the registry matches it. */
  missingId?: string
  view: ArtifactView
  onViewChange: (view: ArtifactView) => void
  onClose: () => void
  artifacts: Artifact[]
  runs: PipelineRun[]
  environments: CicdEnvironment[]
  deployments: CicdDeployment[]
  frozenEnvIds: Set<string>
  onQuarantine: (a: Artifact) => void
  onRelease: (a: Artifact) => void
  onDelete: (a: Artifact) => void
}) {
  // Focus lands on the panel, not on the first copy button (whose tooltip
  // would otherwise open with the sheet).
  const titleRef = React.useRef<HTMLDivElement>(null)
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        initialFocus={titleRef}
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        <div ref={titleRef} tabIndex={-1} className="sr-only">
          Artifact details
        </div>
        {artifact ? (
          <ArtifactSheetContent
            artifact={artifact}
            view={view}
            onViewChange={onViewChange}
            artifacts={artifacts}
            runs={runs}
            environments={environments}
            deployments={deployments}
            frozenEnvIds={frozenEnvIds}
            onQuarantine={onQuarantine}
            onRelease={onRelease}
            onDelete={onDelete}
          />
        ) : (
          <>
            <SheetHeader className="border-b px-6 py-5">
              <SheetTitle>Artifact not found</SheetTitle>
              <SheetDescription>
                <span className="font-mono text-xs">{missingId}</span> is not in
                the registry.
              </SheetDescription>
            </SheetHeader>
            <SheetBody>
              <EmptyState
                size="sm"
                title="No such artifact"
                description="It may have been deleted or removed by the retention policy in this session."
              />
            </SheetBody>
            <SheetFooterActions />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function ArtifactSheetContent({
  artifact,
  view,
  onViewChange,
  artifacts,
  runs,
  environments,
  deployments,
  frozenEnvIds,
  onQuarantine,
  onRelease,
  onDelete,
}: {
  artifact: Artifact
  view: ArtifactView
  onViewChange: (view: ArtifactView) => void
  artifacts: Artifact[]
  runs: PipelineRun[]
  environments: CicdEnvironment[]
  deployments: CicdDeployment[]
  frozenEnvIds: Set<string>
  onQuarantine: (a: Artifact) => void
  onRelease: (a: Artifact) => void
  onDelete: (a: Artifact) => void
}) {
  const open = openCount(artifact)
  const counts = openVulnerabilityCounts(artifact)
  const deployed = artifact.deployedEnvIds.length
  const registry = artifactRegistry(artifact.name)

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5">
        <div className="flex items-start gap-3 pr-8">
          <ArtifactTypeIcon type={artifact.type} size="lg" />
          <div className="min-w-0 flex-1">
            <SheetTitle className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate">
                {artifactShortName(artifact.name)}
              </span>
              <MonoTag value={artifact.version} variant="outline" />
              {artifact.quarantined && <QuarantineBadge size="default" />}
            </SheetTitle>
            <SheetDescription className="mt-0.5 truncate">
              {artifact.type}
              {registry && (
                <>
                  {" · "}
                  <span className="font-mono text-xs">{registry}</span>
                </>
              )}
            </SheetDescription>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
          <MonoTag
            value={shortDigest(artifact.digest)}
            copyValue={artifact.digest}
            copyable
          />
          <SupplyChainCell artifact={artifact} />
          <span className="tabular-nums">
            {formatBytes(artifact.sizeBytes)}
          </span>
          <span>
            published <TimeAgo iso={artifact.createdAt} />
          </span>
        </div>
      </SheetHeader>

      <Tabs
        value={view}
        onValueChange={(v) => onViewChange(v as ArtifactView)}
        className="min-h-0 flex-1 gap-0"
      >
        <div className="border-b px-6 py-2.5">
          <TabsList aria-label="Artifact sections">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="vulnerabilities">
              Findings
              {open > 0 && (
                <CountPill
                  count={open}
                  tone={
                    counts.Critical > 0
                      ? "danger"
                      : counts.High > 0
                        ? "warning"
                        : "muted"
                  }
                  label="open"
                />
              )}
            </TabsTrigger>
            <TabsTrigger value="sbom">SBOM</TabsTrigger>
            <TabsTrigger value="usage">
              Usage
              {deployed > 0 && (
                <CountPill count={deployed} label="environments" />
              )}
            </TabsTrigger>
          </TabsList>
        </div>
        <SheetBody>
          <TabsContent value="overview">
            <ArtifactOverview
              artifact={artifact}
              siblings={artifacts.filter(
                (o) => o.name === artifact.name && o.id !== artifact.id
              )}
              run={runs.find((r) => r.id === artifact.runId)}
              environments={environments}
              frozenEnvIds={frozenEnvIds}
              onReviewFindings={() => onViewChange("vulnerabilities")}
            />
          </TabsContent>
          <TabsContent value="vulnerabilities">
            <ArtifactVulnerabilities artifact={artifact} />
          </TabsContent>
          <TabsContent value="sbom">
            <ArtifactSbom artifact={artifact} />
          </TabsContent>
          <TabsContent value="usage">
            <ArtifactUsage
              artifact={artifact}
              environments={environments}
              deployments={deployments}
              frozenEnvIds={frozenEnvIds}
            />
          </TabsContent>
        </SheetBody>
      </Tabs>

      <SheetFooterActions
        tertiary={
          deployed > 0 ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    aria-disabled
                    className="text-muted-foreground opacity-60"
                    onClick={(e) => e.preventDefault()}
                  />
                }
              >
                <Trash2Icon /> Delete
              </TooltipTrigger>
              <TooltipContent className="max-w-64">
                Running in {deployed}{" "}
                {deployed === 1 ? "environment" : "environments"}. Roll those
                forward or back before deleting this version.
              </TooltipContent>
            </Tooltip>
          ) : (
            <Button variant="destructive" onClick={() => onDelete(artifact)}>
              <Trash2Icon /> Delete
            </Button>
          )
        }
        cancelLabel="Close"
        primary={
          artifact.quarantined ? (
            <Button onClick={() => onRelease(artifact)}>
              <ArchiveRestoreIcon /> Release quarantine
            </Button>
          ) : (
            <Button variant="outline" onClick={() => onQuarantine(artifact)}>
              <ShieldBanIcon /> Quarantine
            </Button>
          )
        }
      />
    </>
  )
}
