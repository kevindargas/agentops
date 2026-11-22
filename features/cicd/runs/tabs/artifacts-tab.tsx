"use client"

import Link from "next/link"
import { cn } from "cn"
import {
  ArrowUpRightIcon,
  BoxIcon,
  BrainCircuitIcon,
  ContainerIcon,
  FingerprintIcon,
  PackageIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  ShieldOffIcon,
  ShipWheelIcon,
  TagIcon,
} from "lucide-react"

import { RecordSection } from "@/components/record/record-section"
import { EmptyState } from "@/components/shared/empty-state"
import { StateBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import {
  isRunActive,
  openVulnerabilityCounts,
  runJobs,
  type Artifact,
  type ArtifactType,
  type PipelineRun,
} from "@/lib/data/cicd"
import { formatBytes } from "@/lib/format"

import { EnvChip, MonoTag, SegmentBar, TimeAgo, shortDigest } from "../../kit"
import { artifactStore, environmentStore, runStore } from "../../store"

const typeIcon: Record<ArtifactType, React.ReactNode> = {
  "Container image": <ContainerIcon />,
  "npm package": <PackageIcon />,
  "Python wheel": <BoxIcon />,
  "Helm chart": <ShipWheelIcon />,
  "Model bundle": <BrainCircuitIcon />,
}

function ArtifactRow({
  artifact,
  builtBy,
}: {
  artifact: Artifact
  /** Shown for an artifact another run built. */
  builtBy?: PipelineRun
}) {
  const environments = environmentStore.use()
  const open = openVulnerabilityCounts(artifact)
  const openTotal = open.Critical + open.High + open.Medium + open.Low
  const deployed = environments.filter((e) =>
    artifact.deployedEnvIds.includes(e.id)
  )
  return (
    <li className="grid gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="flex min-w-0 gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40 text-muted-foreground [&_svg]:size-4">
          {typeIcon[artifact.type]}
        </span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={`/cicd/artifacts?artifact=${artifact.id}`}
              className="min-w-0 truncate font-mono text-sm font-medium underline-offset-4 hover:underline"
              title={artifact.name}
            >
              {artifact.name}
            </Link>
            <MonoTag value={artifact.version} icon={<TagIcon />} />
            {artifact.quarantined && (
              <StateBadge state="Quarantined" size="sm" />
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{artifact.type}</span>
            <span aria-hidden>·</span>
            <span className="tabular-nums">
              {formatBytes(artifact.sizeBytes)}
            </span>
            <span aria-hidden>·</span>
            <TimeAgo iso={artifact.createdAt} />
            {builtBy && (
              <>
                <span aria-hidden>·</span>
                <span>
                  built by{" "}
                  <Link
                    href={`/cicd/runs/${builtBy.id}`}
                    className="font-mono text-foreground underline-offset-4 hover:underline"
                  >
                    {builtBy.id}
                  </Link>
                </span>
              </>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <MonoTag
              value={shortDigest(artifact.digest)}
              copyValue={artifact.digest}
              copyable
              icon={<FingerprintIcon />}
            />
            {artifact.tags
              .filter((t) => t !== artifact.version)
              .slice(0, 3)
              .map((t) => (
                <MonoTag key={t} value={t} variant="outline" />
              ))}
          </div>
          {artifact.quarantined && artifact.quarantineReason && (
            <p className="text-xs text-danger-text">
              {artifact.quarantineReason}
            </p>
          )}
          {deployed.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs text-muted-foreground">Running in</span>
              {deployed.map((e) => (
                <Link
                  key={e.id}
                  href={`/cicd/environments?env=${e.id}`}
                  className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <EnvChip
                    name={e.name}
                    tier={e.tier}
                    locked={Boolean(e.lock)}
                    size="sm"
                  />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2.5 text-xs md:border-l md:pl-6">
        <p
          className={cn(
            "flex items-center gap-1.5 font-medium",
            artifact.signed ? "text-success-text" : "text-warning-text"
          )}
        >
          {artifact.signed ? (
            <ShieldCheckIcon className="size-3.5 shrink-0" />
          ) : (
            <ShieldOffIcon className="size-3.5 shrink-0" />
          )}
          <span className="truncate">
            {artifact.signed ? "Signed" : "Not signed"}
            <span className="font-normal text-muted-foreground">
              {" "}
              · SLSA L{artifact.slsaLevel}
            </span>
          </span>
        </p>
        {artifact.signer && (
          <p
            className="-mt-1.5 truncate font-mono text-2xs text-muted-foreground"
            title={artifact.signer}
          >
            {artifact.signer}
          </p>
        )}
        <div className="flex flex-col gap-1">
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <ShieldAlertIcon className="size-3.5 shrink-0" />
            {openTotal
              ? `${openTotal} open ${openTotal === 1 ? "vulnerability" : "vulnerabilities"}`
              : "No open vulnerabilities"}
          </p>
          {openTotal > 0 && (
            <SegmentBar
              size="sm"
              legend
              ariaLabel="Open vulnerabilities by severity"
              segments={[
                { label: "Critical", value: open.Critical, tone: "danger" },
                { label: "High", value: open.High, tone: "warning" },
                { label: "Medium", value: open.Medium, tone: "info" },
                { label: "Low", value: open.Low, tone: "muted" },
              ]}
            />
          )}
        </div>
        <Button
          variant="outline"
          size="xs"
          className="mt-auto self-start"
          render={<Link href={`/cicd/artifacts?artifact=${artifact.id}`} />}
        >
          SBOM and provenance <ArrowUpRightIcon />
        </Button>
      </div>
    </li>
  )
}

/** What a run published, and for a deploy run what it shipped. */
export function ArtifactsTab({ run }: { run: PipelineRun }) {
  const artifacts = artifactStore.use()
  const runs = runStore.use()
  const produced = run.artifactIds
    .map((id) => artifacts.find((a) => a.id === id))
    .filter((a): a is Artifact => Boolean(a))
  const shipped = artifacts.find((a) => a.id === run.sourceArtifactId)
  const publishJob = runJobs(run).find(
    (j) => j.kind === "publish" || j.kind === "package"
  )

  if (!produced.length && !shipped)
    return (
      <EmptyState
        icon={<PackageIcon />}
        title={
          publishJob && isRunActive(run)
            ? "Nothing published yet"
            : "This run published no artifacts"
        }
        description={
          !publishJob
            ? "The pipeline has no publish job."
            : publishJob.status === "Skipped"
              ? `${publishJob.name} was skipped, so nothing reached the registry.`
              : isRunActive(run)
                ? `The artifact appears here when ${publishJob.name} finishes.`
                : `${publishJob.name} did not complete.`
        }
        action={
          <Button
            variant="outline"
            size="sm"
            render={<Link href={`/cicd/artifacts?repo=${run.repoId}`} />}
          >
            Artifacts of this repository
          </Button>
        }
      />
    )

  return (
    <div className="flex flex-col gap-6">
      {shipped && (
        <RecordSection
          title="Shipped by this run"
          description="Built and verified earlier; this run deploys it unchanged."
        >
          <ul className="flex flex-col divide-y divide-border/70">
            <ArtifactRow
              artifact={shipped}
              builtBy={runs.find((r) => r.id === shipped.runId)}
            />
          </ul>
        </RecordSection>
      )}
      {produced.length > 0 && (
        <RecordSection title="Published by this run" count={produced.length}>
          <ul className="flex flex-col divide-y divide-border/70">
            {produced.map((a) => (
              <ArtifactRow key={a.id} artifact={a} />
            ))}
          </ul>
        </RecordSection>
      )}
    </div>
  )
}
