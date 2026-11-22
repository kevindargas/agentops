"use client"

import Link from "next/link"
import { cn } from "cn"
import {
  CircleSlashIcon,
  HourglassIcon,
  ShieldQuestionIcon,
  TerminalIcon,
  TriangleAlertIcon,
} from "lucide-react"

import { RecordLayout } from "@/components/record/record-layout"
import { RecordSection } from "@/components/record/record-section"
import { DetailList, type DetailItem } from "@/components/shared/detail-list"
import { RecordLink } from "@/components/shared/record-link"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  approverGroupNames,
  getRunJob,
  jobStartedAt,
  runActiveSec,
  runJobs,
  type Pipeline,
  type PipelineRun,
  type RunJob,
} from "@/lib/data/cicd"
import { formatCost, formatDateTime } from "@/lib/format"

import { jobBlockedReason } from "../engine"
import {
  BranchChip,
  CommitRef,
  DurationText,
  EnvChip,
  FailureBadge,
  LiveDuration,
  MonoTag,
  ProviderIcon,
  TriggerChip,
  formatSeconds,
} from "../kit"
import { environmentStore, repoStore } from "../store"
import { FailureAnalysis } from "./failure-analysis"
import { RunTimeline } from "./run-timeline"
import { firstErrorLine } from "./selectors"
import type { RunNav } from "./use-run-nav"

/* -------------------------------------------------------------------------- */
/* Attention banner                                                            */
/* -------------------------------------------------------------------------- */

/**
 * The one thing about this run that needs someone: a gate to decide, a
 * failure to open, a deploy held by a lock or freeze. Renders nothing when
 * the run needs nobody.
 */
export function RunAttention({
  run,
  gate,
  nav,
}: {
  run: PipelineRun
  gate?: RunJob
  nav: RunNav
}) {
  const environments = environmentStore.use()

  if (gate) {
    const env = environments.find((e) => e.id === gate.environmentId)
    const approved = gate.approvals.filter(
      (a) => a.status === "Approved"
    ).length
    const since = jobStartedAt(run, gate)
    const groups = env
      ? approverGroupNames(env.protection.approverGroupIds)
      : []
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning/20 text-warning-text">
          <ShieldQuestionIcon className="size-4" />
        </span>
        <div className="min-w-0 flex-1 basis-64">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
            Waiting for approval
            {run.version && <MonoTag value={run.version} variant="outline" />}
            {env && (
              <>
                <span className="font-normal text-muted-foreground">to</span>
                <EnvChip
                  name={env.name}
                  tier={env.tier}
                  locked={Boolean(env.lock)}
                  size="sm"
                />
              </>
            )}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {approved} of {gate.requiredApprovals}{" "}
            {gate.requiredApprovals === 1 ? "approval" : "approvals"}
            {since && (
              <>
                {" "}
                · parked for <LiveDuration since={since} />
              </>
            )}
            {groups.length > 0 && <> · {groups.join(", ")} can approve</>}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => nav.openJob(gate.id)}
        >
          Review gate
        </Button>
      </div>
    )
  }

  if (run.status === "Failed" && run.failure) {
    const failure = run.failure
    const job = getRunJob(run, failure.jobId)
    const step = job?.steps.find((s) => s.id === failure.stepId)
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2.5">
        <FailureBadge category={failure.category} />
        <div className="min-w-0 flex-1 basis-64">
          <p className="truncate text-sm font-medium" title={failure.message}>
            {failure.message}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {job?.name ?? failure.jobId}
            {step ? ` → ${step.name}` : ""} · exit code {failure.exitCode}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            nav.openJob(failure.jobId, firstErrorLine(run, failure.jobId))
          }
        >
          <TerminalIcon /> Open failing step
        </Button>
      </div>
    )
  }

  const held = runJobs(run)
    .map((job) => ({ job, reason: jobBlockedReason(run, job) }))
    .find((x) => x.reason)
  if (held)
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5">
        <TriangleAlertIcon className="size-4 shrink-0 text-warning-text" />
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-sm font-medium">{held.job.name} is held</p>
          <p className="text-xs text-muted-foreground">{held.reason}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          render={
            <Link href={`/cicd/environments?env=${held.job.environmentId}`} />
          }
        >
          Open environment
        </Button>
      </div>
    )

  if (run.status === "Queued")
    return (
      <div className="flex items-center gap-3 rounded-xl border bg-muted/30 px-4 py-2.5 text-sm">
        <HourglassIcon className="size-4 shrink-0 text-muted-foreground" />
        <span>
          Queued for <LiveDuration since={run.queuedAt} />. The first jobs start
          as soon as a runner with a matching label is free.
        </span>
      </div>
    )

  if (run.status === "Canceled")
    return (
      <div className="flex items-center gap-3 rounded-xl border bg-muted/30 px-4 py-2.5 text-sm text-muted-foreground">
        <CircleSlashIcon className="size-4 shrink-0" />
        Canceled after {formatSeconds(runActiveSec(run))} of work. Jobs that had
        not started were skipped.
      </div>
    )

  return null
}

/* -------------------------------------------------------------------------- */
/* Summary tab                                                                 */
/* -------------------------------------------------------------------------- */

export function RunSummary({
  run,
  pipeline,
  selectedJobId,
  nav,
  onRerunFailed,
}: {
  run: PipelineRun
  pipeline: Pipeline | undefined
  selectedJobId?: string
  nav: RunNav
  onRerunFailed: () => void
}) {
  const repo = repoStore.use().find((r) => r.id === run.repoId)
  const jobs = runJobs(run)
  const done = jobs.filter(
    (j) => j.status === "Succeeded" || j.status === "Failed"
  ).length
  const ran = jobs.filter((j) => j.startOffsetSec !== undefined && !j.manual)
  const queueTotal = ran.reduce((s, j) => s + j.queuedSec, 0)
  const gateWait = Math.max(0, run.durationSec - runActiveSec(run))
  const links = [
    run.links.releaseId && { label: "Release", id: run.links.releaseId },
    run.links.evalRunId && { label: "Eval run", id: run.links.evalRunId },
    run.links.changeNumber && {
      label: "Change request",
      id: run.links.changeNumber,
    },
    run.trigger.upstreamRunId && {
      label: "Triggered by run",
      id: run.trigger.upstreamRunId,
    },
    run.retryOf && { label: "Retry of", id: run.retryOf },
  ].filter((x): x is { label: string; id: string } => Boolean(x))

  const details: DetailItem[] = [
    {
      label: "Pipeline",
      value: (
        <Link href={`/cicd/pipelines/${run.pipelineId}`} className="truncate">
          {pipeline?.name ?? run.pipelineId}
        </Link>
      ),
    },
    {
      label: "Repository",
      value: repo ? (
        <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-xs">
          <ProviderIcon provider={repo.provider} />
          <span className="truncate">{repo.fullName}</span>
        </span>
      ) : (
        run.repoId
      ),
    },
    {
      label: "Ref",
      value: (
        <BranchChip
          branch={run.trigger.tag ?? run.branch}
          tag={Boolean(run.trigger.tag)}
          pullRequest={run.pullRequest?.number}
          className="max-w-full"
        />
      ),
    },
    {
      label: "Commit",
      value: (
        <CommitRef
          sha={run.commit.sha}
          authorId={run.commit.authorId}
          showAuthorName
        />
      ),
    },
    {
      label: "Trigger",
      value: <TriggerChip kind={run.trigger.kind} variant="plain" />,
    },
    {
      label: "Triggered by",
      value: run.trigger.actorId ? (
        <UserChip userId={run.trigger.actorId} size="xs" />
      ) : (
        <span className="text-muted-foreground">
          {run.trigger.kind === "schedule" ? "Scheduler" : "System"}
        </span>
      ),
    },
    { label: "Queued", value: formatDateTime(run.queuedAt) },
    ...(run.startedAt
      ? [{ label: "Started", value: formatDateTime(run.startedAt) }]
      : []),
    ...(run.finishedAt
      ? [{ label: "Finished", value: formatDateTime(run.finishedAt) }]
      : []),
  ]

  const timing: DetailItem[] = [
    {
      label: "Working time",
      value: <DurationText seconds={runActiveSec(run)} />,
    },
    ...(gateWait > 0
      ? [
          {
            label: "Parked at gates",
            value: <DurationText seconds={gateWait} />,
          },
        ]
      : []),
    {
      label: "Queue before start",
      value: <DurationText seconds={run.queueSec} />,
    },
    {
      label: "Runner waits",
      value: <DurationText seconds={queueTotal} />,
      hint: "Summed across jobs",
    },
    {
      label: "Build minutes",
      value: (
        <span className="tabular-nums">{run.buildMinutes.toFixed(1)}</span>
      ),
    },
    {
      label: "Runner cost",
      value: <span className="tabular-nums">{formatCost(run.cost, 3)}</span>,
    },
  ]

  return (
    <RecordLayout
      aside={
        <>
          <RecordSection title="Details" size="sm">
            <DetailList variant="rows" dense items={details} />
          </RecordSection>
          <RecordSection title="Time and cost" size="sm">
            <DetailList variant="rows" dense items={timing} />
          </RecordSection>
          {links.length > 0 && (
            <RecordSection title="Linked records" size="sm">
              <ul className="flex flex-col divide-y divide-border/70">
                {links.map((l) => (
                  <li
                    key={l.id}
                    className="flex items-center justify-between gap-3 py-1.5 text-sm first:pt-0 last:pb-0"
                  >
                    <span className="text-xs font-medium text-muted-foreground">
                      {l.label}
                    </span>
                    <RecordLink number={l.id} auto />
                  </li>
                ))}
              </ul>
            </RecordSection>
          )}
        </>
      }
    >
      {run.status === "Failed" && run.failure && (
        <FailureAnalysis run={run} nav={nav} onRerunFailed={onRerunFailed} />
      )}
      <RecordSection
        title="Timeline"
        description={
          <span className={cn("tabular-nums")}>
            {done} of {jobs.length} jobs finished ·{" "}
            {formatSeconds(runActiveSec(run))} working
            {queueTotal > 0
              ? ` · ${formatSeconds(queueTotal)} waiting for runners`
              : ""}
            . Select a job to open its log.
          </span>
        }
      >
        <RunTimeline
          run={run}
          selectedJobId={selectedJobId}
          onSelectJob={(id) => nav.openJob(id)}
        />
      </RecordSection>
    </RecordLayout>
  )
}
