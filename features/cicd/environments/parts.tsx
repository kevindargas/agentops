"use client"

import Link from "next/link"
import { cn } from "cn"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  FileCheck2Icon,
  InfoIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  ShieldOffIcon,
  XCircleIcon,
} from "lucide-react"

import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import {
  activeFreezeFor,
  getRepository,
  openVulnerabilityCounts,
  type Artifact,
  type CicdDeployment,
  type CicdEnvironment,
} from "@/lib/data/cicd"

import { engineNow } from "../engine"
import {
  EnvChip,
  MonoTag,
  ProviderIcon,
  SegmentBar,
  TimeAgo,
  shortDigest,
} from "../kit"
import { freezeWindowStore } from "../store"
import {
  type CheckState,
  type PreflightCheck,
  type StrategyOption,
} from "./selectors"

/** Repository name with its provider mark. */
export function ServiceName({
  repoId,
  className,
}: {
  repoId: string
  className?: string
}) {
  const repo = getRepository(repoId)
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 text-sm font-medium",
        className
      )}
      title={repo?.fullName}
    >
      {repo && <ProviderIcon provider={repo.provider} />}
      <span className="truncate">{repo?.name ?? repoId}</span>
    </span>
  )
}

/** `EnvChip` that reads the lock and the active freeze from the stores. */
export function LiveEnvChip({
  env,
  size,
  className,
}: {
  env: CicdEnvironment
  size?: "sm" | "default"
  className?: string
}) {
  const freezes = freezeWindowStore.use()
  return (
    <EnvChip
      name={env.name}
      tier={env.tier}
      locked={Boolean(env.lock)}
      frozen={Boolean(activeFreezeFor(env.id, freezes, engineNow()))}
      size={size}
      className={className}
    />
  )
}

const checkMeta: Record<
  CheckState,
  { icon: React.ReactNode; className: string; label: string }
> = {
  pass: {
    icon: <CheckCircle2Icon />,
    className: "text-success",
    label: "Passed",
  },
  fail: {
    icon: <XCircleIcon />,
    className: "text-destructive",
    label: "Blocking",
  },
  warn: {
    icon: <AlertTriangleIcon />,
    className: "text-warning-text",
    label: "Warning",
  },
  info: {
    icon: <InfoIcon />,
    className: "text-muted-foreground",
    label: "Note",
  },
}

/** Pre-flight checks as a list; failing rows say what would unblock them. */
export function PreflightList({
  checks,
  dense = false,
  className,
}: {
  checks: PreflightCheck[]
  /** One line per check, without the unblock hint. */
  dense?: boolean
  className?: string
}) {
  return (
    <ul
      className={cn(
        "divide-y divide-border/70 rounded-lg border bg-card",
        className
      )}
    >
      {checks.map((check) => {
        const meta = checkMeta[check.state]
        return (
          <li
            key={check.id}
            data-state={check.state}
            className={cn(
              "flex items-start gap-2.5 px-3",
              dense ? "py-1.5" : "py-2.5",
              check.state === "fail" && "bg-destructive/5"
            )}
          >
            <span
              role="img"
              aria-label={meta.label}
              className={cn("mt-0.5 shrink-0 [&_svg]:size-4", meta.className)}
            >
              {meta.icon}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium">{check.label}</span>
                {check.href && (
                  <Link
                    href={check.href}
                    className="shrink-0 text-2xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {check.hrefLabel ?? "Open"}
                  </Link>
                )}
              </div>
              <p
                className={cn(
                  "text-xs text-muted-foreground",
                  dense && "truncate"
                )}
                title={dense ? check.detail : undefined}
              >
                {check.detail}
              </p>
              {!dense && check.unblock && (
                <p className="text-xs text-foreground">
                  <span className="font-medium">To unblock: </span>
                  {check.unblock}
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Signature, provenance and open findings of the artifact that ships. */
export function ArtifactFacts({ artifact }: { artifact: Artifact }) {
  const open = openVulnerabilityCounts(artifact)
  const openTotal = open.Critical + open.High + open.Medium + open.Low
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <MonoTag
          value={shortDigest(artifact.digest)}
          copyValue={artifact.digest}
          copyable
        />
        <span
          className={cn(
            "inline-flex items-center gap-1 text-xs font-medium [&_svg]:size-3.5",
            artifact.signed ? "text-success-text" : "text-danger-text"
          )}
        >
          {artifact.signed ? <ShieldCheckIcon /> : <ShieldOffIcon />}
          {artifact.signed ? "Signed" : "Unsigned"}
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground [&_svg]:size-3.5">
          <FileCheck2Icon /> SLSA {artifact.slsaLevel}
        </span>
        {artifact.quarantined && (
          <StateBadge
            state="Quarantined"
            size="sm"
            icon={<ShieldAlertIcon />}
          />
        )}
        <Link
          href={`/cicd/artifacts?artifact=${artifact.id}`}
          className="ml-auto text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Open artifact
        </Link>
      </div>
      {openTotal === 0 ? (
        <p className="text-xs text-muted-foreground">
          No open vulnerabilities in {artifact.sbom.components} components.
        </p>
      ) : (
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
  )
}

/** Step preview for a rollout strategy: numbered stops on a short line. */
export function StrategySteps({
  option,
  className,
}: {
  option: StrategyOption
  className?: string
}) {
  return (
    <ol
      aria-label={`${option.value} steps`}
      className={cn("flex flex-wrap items-center gap-y-1", className)}
    >
      {option.steps.map((step, i) => (
        <li key={`${step}-${i}`} className="flex items-center">
          {i > 0 && <span aria-hidden className="mx-1 h-px w-3 bg-border" />}
          <span className="inline-flex h-5 items-center rounded-md bg-muted px-1.5 text-2xs font-medium whitespace-nowrap tabular-nums">
            {step}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Approvals collected so far: one bar per required approval, then who. */
export function ApprovalProgress({
  deployment,
  className,
}: {
  deployment: CicdDeployment
  className?: string
}) {
  const decided = deployment.approvals.filter((a) => a.status !== "Pending")
  const approved = decided.filter((a) => a.status === "Approved").length
  const required = Math.max(deployment.requiredApprovals, approved)
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium tabular-nums">
          {approved} of {deployment.requiredApprovals} approval
          {deployment.requiredApprovals === 1 ? "" : "s"}
        </span>
      </div>
      {required > 0 && (
        <div className="flex gap-1" aria-hidden>
          {Array.from({ length: required }).map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                i < approved ? "bg-success" : "bg-warning/50"
              )}
            />
          ))}
        </div>
      )}
      {decided.length > 0 && (
        <ul className="flex flex-col gap-2">
          {decided.map((a) => (
            <li key={`${a.userId}-${a.at}`} className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between gap-2">
                <UserChip userId={a.userId} size="xs" />
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 text-xs font-medium [&_svg]:size-3.5",
                    a.status === "Approved"
                      ? "text-success-text"
                      : "text-danger-text"
                  )}
                >
                  {a.status === "Approved" ? (
                    <CheckCircle2Icon />
                  ) : (
                    <XCircleIcon />
                  )}
                  {a.status}
                  {a.at && (
                    <TimeAgo
                      iso={a.at}
                      className="font-normal text-muted-foreground"
                    />
                  )}
                </span>
              </div>
              {a.comment && (
                <p className="pl-6.5 text-xs text-muted-foreground">
                  “{a.comment}”
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
