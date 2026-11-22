"use client"

import Link from "next/link"
import { cn } from "cn"
import {
  ArrowUpRightIcon,
  CheckIcon,
  CircleDashedIcon,
  FileSignatureIcon,
  GitCommitHorizontalIcon,
  HammerIcon,
  RocketIcon,
  ScanSearchIcon,
  TriangleAlertIcon,
  WorkflowIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react"

import { Eyebrow } from "@/components/shared/eyebrow"
import { toneClasses, type Tone } from "@/components/shared/status-badge"
import {
  getPipeline,
  getRepository,
  openVulnerabilityCounts,
  runActiveSec,
  type Artifact,
  type CicdEnvironment,
  type PipelineRun,
} from "@/lib/data/cicd"
import {
  CommitRef,
  EnvChip,
  ProviderIcon,
  RunStatusBadge,
  formatSeconds,
  triggerLabel,
} from "@/features/cicd/kit"

import { severities } from "./selectors"
import { SlsaPips } from "./shared"

type Verdict = "verified" | "attention" | "failed" | "pending"

const verdictMeta: Record<
  Verdict,
  { tone: Tone; icon: LucideIcon; node: string }
> = {
  verified: {
    tone: "success",
    icon: CheckIcon,
    node: "border-success/40 bg-success/10 text-success-text",
  },
  attention: {
    tone: "warning",
    icon: TriangleAlertIcon,
    node: "border-warning/45 bg-warning/15 text-warning-text",
  },
  failed: {
    tone: "danger",
    icon: XIcon,
    node: "border-destructive/40 bg-destructive/10 text-danger-text",
  },
  pending: {
    tone: "muted",
    icon: CircleDashedIcon,
    node: "border-dashed border-border bg-card text-muted-foreground",
  },
}

interface Stop {
  key: string
  step: string
  icon: LucideIcon
  verdict: Verdict
  /** Short verdict text beside the step name. */
  claim: string
  body: React.ReactNode
  link?: { href?: string; onClick?: () => void; label: string }
}

/**
 * The artifact's chain of custody, top to bottom: the commit it was built
 * from, the run that built it, the build attestation, the signature, the scan
 * and where it runs. Every stop states what was verified and links to the
 * record that proves it; the rail turns solid green only while every stop
 * above it holds.
 */
export function ProvenanceChain({
  artifact,
  run,
  environments,
  frozenEnvIds,
  onReviewFindings,
}: {
  artifact: Artifact
  run?: PipelineRun
  environments: CicdEnvironment[]
  frozenEnvIds: Set<string>
  onReviewFindings: () => void
}) {
  const repo = getRepository(artifact.repoId)
  const pipeline = getPipeline(artifact.pipelineId)
  const counts = openVulnerabilityCounts(artifact)
  const open = severities.reduce((s, k) => s + counts[k], 0)
  const accepted = artifact.vulnerabilities.filter(
    (v) => v.status === "Accepted risk"
  ).length
  const running = artifact.deployedEnvIds
    .map((id) => environments.find((e) => e.id === id))
    .filter((e): e is CicdEnvironment => Boolean(e))
  const protection = repo?.branchProtection

  const stops: Stop[] = [
    {
      key: "source",
      step: "Source",
      icon: GitCommitHorizontalIcon,
      verdict: protection?.signedCommits ? "verified" : "attention",
      claim: protection?.signedCommits
        ? "Signed commit on a protected branch"
        : "Commit signing not required",
      body: (
        <>
          <CommitRef
            sha={artifact.sha}
            message={run?.commit.message}
            authorId={run?.commit.authorId}
            className="max-w-full"
          />
          {repo && (
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <ProviderIcon provider={repo.provider} />
              <span className="truncate font-mono">{repo.fullName}</span>
              {protection && (
                <span className="shrink-0">
                  · {protection.requiredReviews}{" "}
                  {protection.requiredReviews === 1 ? "review" : "reviews"} ·{" "}
                  {protection.requiredChecks.length} checks
                </span>
              )}
            </p>
          )}
        </>
      ),
      link: repo && {
        href: `/cicd/controls?tab=branches&repo=${repo.id}`,
        label: "Branch protection",
      },
    },
    {
      key: "run",
      step: "Pipeline run",
      icon: WorkflowIcon,
      verdict: !run
        ? "pending"
        : run.status === "Succeeded"
          ? "verified"
          : run.status === "Failed" || run.status === "Canceled"
            ? "failed"
            : "attention",
      claim: !run
        ? "Run record no longer retained"
        : run.status === "Succeeded"
          ? "Every job passed"
          : `Run is ${run.status.toLowerCase()}`,
      body: (
        <>
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="truncate font-medium">
              {pipeline?.name ?? artifact.pipelineId}
            </span>
            {run && (
              <span className="font-mono text-xs text-muted-foreground">
                #{run.number}
              </span>
            )}
            {run && <RunStatusBadge status={run.status} size="sm" />}
          </p>
          {run && (
            <p className="text-xs text-muted-foreground">
              {triggerLabel(run.trigger.kind)} on{" "}
              <span className="font-mono">{run.branch}</span> ·{" "}
              {formatSeconds(runActiveSec(run))} ·{" "}
              {run.stages.reduce((s, st) => s + st.jobs.length, 0)} jobs
            </p>
          )}
        </>
      ),
      link: { href: `/cicd/runs/${artifact.runId}`, label: "Open run" },
    },
    {
      key: "build",
      step: "Build provenance",
      icon: HammerIcon,
      verdict:
        artifact.slsaLevel >= 2
          ? "verified"
          : artifact.slsaLevel === 1
            ? "attention"
            : "failed",
      claim:
        artifact.slsaLevel >= 2
          ? `Attested by a trusted builder`
          : artifact.slsaLevel === 1
            ? "Provenance exists but is not verifiable"
            : "No provenance attestation",
      body: (
        <>
          <p className="flex items-center gap-2 text-sm">
            <SlsaPips level={artifact.slsaLevel} />
            <span className="font-medium">
              SLSA build level {artifact.slsaLevel}
            </span>
          </p>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {artifact.builder}
          </p>
        </>
      ),
      link: { href: "/cicd/controls?gate=gate-provenance", label: "Gate" },
    },
    {
      key: "signature",
      step: "Signature",
      icon: FileSignatureIcon,
      verdict: artifact.signed ? "verified" : "failed",
      claim: artifact.signed
        ? "Signature matches the digest"
        : "Unsigned: refused by staging and production",
      body: artifact.signed ? (
        <p className="font-mono text-xs break-words text-muted-foreground">
          {artifact.signer}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          The publish job pushed this digest without a cosign signature.
        </p>
      ),
      link: {
        href: "/cicd/controls?gate=gate-signed-artifact",
        label: "Gate",
      },
    },
    {
      key: "scan",
      step: "Scan and SBOM",
      icon: ScanSearchIcon,
      verdict:
        counts.Critical > 0
          ? "failed"
          : counts.High > 0
            ? "attention"
            : "verified",
      claim:
        counts.Critical > 0
          ? "Open critical finding"
          : counts.High > 0
            ? "Open high findings"
            : open > 0
              ? "No critical or high findings open"
              : "No open findings",
      body: (
        <>
          <p className="text-sm">
            {open === 0 ? (
              <span className="font-medium">Clean scan</span>
            ) : (
              <span className="font-medium tabular-nums">
                {severities
                  .filter((s) => counts[s] > 0)
                  .map((s) => `${counts[s]} ${s.toLowerCase()}`)
                  .join(" · ")}
              </span>
            )}
            {accepted > 0 && (
              <span className="text-muted-foreground">
                {" "}
                · {accepted} accepted risk
              </span>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {artifact.sbom.format} · {artifact.sbom.components} components
          </p>
        </>
      ),
      link: { onClick: onReviewFindings, label: "Review findings" },
    },
    {
      key: "deployed",
      step: "Deployed",
      icon: RocketIcon,
      verdict: artifact.quarantined
        ? "failed"
        : running.length > 0
          ? "verified"
          : "pending",
      claim: artifact.quarantined
        ? "Quarantined: every deployment is refused"
        : running.length > 0
          ? `Running in ${running.length} ${running.length === 1 ? "environment" : "environments"}`
          : "Not running anywhere",
      body:
        running.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {running.map((env) => (
              <Link
                key={env.id}
                href={`/cicd/environments?env=${env.id}`}
                className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <EnvChip
                  name={env.name}
                  tier={env.tier}
                  locked={Boolean(env.lock)}
                  frozen={frozenEnvIds.has(env.id)}
                  className="transition-opacity hover:opacity-80"
                />
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {artifact.quarantined
              ? "The environments pre-flight blocks this digest until the quarantine is released."
              : "No environment's current deployment points at this digest."}
          </p>
        ),
      link:
        running.length === 0
          ? { href: "/cicd/environments", label: "Environments" }
          : undefined,
    },
  ]

  // The rail stays solid only while every stop so far is verified.
  const intactAt = stops.map((_, i) =>
    stops.slice(0, i + 1).every((s) => s.verdict === "verified")
  )

  return (
    <ol aria-label="Provenance chain" className="flex flex-col">
      {stops.map((stop, i) => {
        const meta = verdictMeta[stop.verdict]
        const VerdictIcon = meta.icon
        const StepIcon = stop.icon
        const intact = intactAt[i]
        const last = i === stops.length - 1
        return (
          <li
            key={stop.key}
            data-verdict={stop.verdict}
            className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3"
          >
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "relative inline-flex size-7 shrink-0 items-center justify-center rounded-full border",
                  meta.node
                )}
              >
                <StepIcon aria-hidden className="size-3.5" />
                <span
                  aria-hidden
                  className={cn(
                    "absolute -right-1 -bottom-1 inline-flex size-3.5 items-center justify-center rounded-full ring-2 ring-popover",
                    stop.verdict === "pending"
                      ? "bg-muted text-muted-foreground"
                      : cn(toneClasses[meta.tone].dot, "text-background")
                  )}
                >
                  <VerdictIcon className="size-2.5" strokeWidth={3} />
                </span>
              </span>
              {!last && (
                <span
                  aria-hidden
                  className={cn(
                    "my-1 w-px flex-1",
                    intact
                      ? "bg-success/60"
                      : "bg-[repeating-linear-gradient(to_bottom,var(--border)_0_4px,transparent_4px_8px)]"
                  )}
                />
              )}
            </div>
            <div
              className={cn("flex min-w-0 flex-col gap-1.5", !last && "pb-5")}
            >
              <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <Eyebrow as="span">{stop.step}</Eyebrow>
                  <span
                    className={cn(
                      "text-xs font-medium",
                      toneClasses[meta.tone].text
                    )}
                  >
                    {stop.claim}
                  </span>
                </div>
                {stop.link &&
                  (stop.link.href ? (
                    <Link
                      href={stop.link.href}
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      {stop.link.label}
                      <ArrowUpRightIcon aria-hidden className="size-3" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={stop.link.onClick}
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      {stop.link.label}
                      <ArrowUpRightIcon aria-hidden className="size-3" />
                    </button>
                  ))}
              </div>
              {stop.body}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
