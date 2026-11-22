"use client"

import Link from "next/link"
import { cn } from "cn"
import {
  CircleSlashIcon,
  ClockIcon,
  HourglassIcon,
  RecycleIcon,
  ServerIcon,
  ShieldCheckIcon,
  SkipForwardIcon,
  TimerIcon,
  TriangleAlertIcon,
} from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { UserChip } from "@/components/shared/user-chip"
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select"
import {
  approverGroupNames,
  isJobDone,
  jobStartedAt,
  runJobs,
  type PipelineRun,
  type RunJob,
} from "@/lib/data/cicd"
import { formatDateTime } from "@/lib/format"

import { jobBlockedReason } from "../engine"
import {
  DurationText,
  EnvChip,
  JobKindIcon,
  JobStatusBadge,
  JobStatusIcon,
  LiveDuration,
  MonoTag,
  TimeAgo,
  jobKindLabel,
} from "../kit"
import { environmentStore } from "../store"
import { GateActions } from "./gate-actions"
import { LogViewer } from "./log-viewer"
import { idleJobReason } from "./selectors"
import type { RunNav } from "./use-run-nav"

/* -------------------------------------------------------------------------- */
/* Job rail                                                                    */
/* -------------------------------------------------------------------------- */

function JobRail({
  run,
  selectedId,
  onSelect,
}: {
  run: PipelineRun
  selectedId: string | undefined
  onSelect: (jobId: string) => void
}) {
  return (
    <>
      {/* Phone and tablet: one select instead of a rail. */}
      <NativeSelect
        className="w-full lg:hidden"
        aria-label="Job"
        value={selectedId ?? ""}
        onChange={(e) => onSelect(e.target.value)}
      >
        {run.stages.map((stage) => (
          <NativeSelectOptGroup key={stage.id} label={stage.name}>
            {stage.jobs.map((job) => (
              <NativeSelectOption key={job.id} value={job.id}>
                {job.name} · {job.status}
              </NativeSelectOption>
            ))}
          </NativeSelectOptGroup>
        ))}
      </NativeSelect>

      <nav
        aria-label="Jobs"
        className="hidden flex-col gap-3 self-start lg:sticky lg:top-[calc(var(--header-height)+3.5rem)] lg:flex"
      >
        {run.stages.map((stage) => (
          <div key={stage.id} className="flex flex-col gap-0.5">
            <Eyebrow className="px-2 pb-1">{stage.name}</Eyebrow>
            {stage.jobs.map((job) => {
              const selected = job.id === selectedId
              const softFailed = job.status === "Failed" && job.allowFailure
              return (
                <button
                  key={job.id}
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => onSelect(job.id)}
                  className={cn(
                    "group/job relative flex h-8 min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    selected
                      ? "bg-muted font-medium text-foreground"
                      : "text-foreground/80 hover:bg-muted/60 hover:text-foreground",
                    job.status === "Skipped" &&
                      !selected &&
                      "text-muted-foreground"
                  )}
                >
                  {selected && (
                    <span
                      aria-hidden
                      className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-brand"
                    />
                  )}
                  <JobStatusIcon
                    status={job.status}
                    glyph={softFailed ? "soft-failed" : undefined}
                    className="size-3.5 shrink-0"
                  />
                  <span className="min-w-0 flex-1 truncate" title={job.name}>
                    {job.name}
                  </span>
                  {job.startOffsetSec !== undefined && !job.manual && (
                    <DurationText
                      seconds={
                        isJobDone(job) ? job.durationSec : job.elapsedSec
                      }
                      className={cn(
                        "shrink-0 font-mono text-2xs",
                        job.status === "Running"
                          ? "text-brand"
                          : "text-muted-foreground"
                      )}
                    />
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </nav>
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Job header                                                                  */
/* -------------------------------------------------------------------------- */

function Fact({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode
  label: string
  children: React.ReactNode
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs">
      <span className="shrink-0 text-muted-foreground [&_svg]:size-3.5">
        {icon}
      </span>
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate font-medium text-foreground tabular-nums">
        {children}
      </span>
    </span>
  )
}

function JobHeader({ run, job }: { run: PipelineRun; job: RunJob }) {
  const env = environmentStore.use().find((e) => e.id === job.environmentId)
  const started = jobStartedAt(run, job)
  const softFailed = job.status === "Failed" && job.allowFailure
  const running = job.status === "Running"
  const progress = running
    ? Math.min(100, (job.elapsedSec / Math.max(1, job.durationSec)) * 100)
    : 0
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted/40 text-muted-foreground">
          <JobKindIcon kind={job.kind} className="size-3.5" />
        </span>
        <h2 className="min-w-0 truncate font-heading text-base font-semibold tracking-tight">
          {job.name}
        </h2>
        <JobStatusBadge
          status={job.status}
          size="sm"
          label={softFailed ? "Failed · allowed" : undefined}
        />
        {job.matrixValue && <MonoTag value={job.matrixValue} />}
        {env && (
          <Link
            href={`/cicd/environments?env=${env.id}`}
            className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <EnvChip
              name={env.name}
              tier={env.tier}
              locked={Boolean(env.lock)}
              size="sm"
            />
          </Link>
        )}
        <span className="text-xs text-muted-foreground">
          {jobKindLabel(job.kind)}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {job.manual ? (
          job.startOffsetSec !== undefined && (
            <Fact
              icon={<HourglassIcon />}
              label={job.status === "Waiting approval" ? "Waiting" : "Waited"}
            >
              {job.status === "Waiting approval" && started ? (
                <LiveDuration since={started} />
              ) : (
                <DurationText seconds={job.durationSec} />
              )}
            </Fact>
          )
        ) : (
          <>
            {job.startOffsetSec !== undefined && (
              <Fact
                icon={<TimerIcon />}
                label={running ? "Elapsed" : "Duration"}
              >
                <DurationText
                  seconds={running ? job.elapsedSec : job.durationSec}
                />
                {running && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    of ~<DurationText seconds={job.durationSec} />
                  </span>
                )}
              </Fact>
            )}
            {job.startOffsetSec !== undefined && (
              <Fact icon={<HourglassIcon />} label="Queued">
                <DurationText seconds={job.queuedSec} />
              </Fact>
            )}
            <Fact icon={<ServerIcon />} label="Runner">
              {job.runnerId ? (
                <Link
                  href={`/cicd/runners?runner=${job.runnerId}`}
                  className="font-mono text-2xs underline-offset-4 hover:underline"
                >
                  {job.runnerId}
                </Link>
              ) : (
                <span className="font-mono text-2xs font-normal text-muted-foreground">
                  {job.runnerLabel}
                </span>
              )}
            </Fact>
          </>
        )}
        {started && (
          <Fact icon={<ClockIcon />} label="Started">
            <span title={formatDateTime(started)}>
              <TimeAgo iso={started} />
            </span>
          </Fact>
        )}
        {!job.manual && !isJobDone(job) && (
          <Fact icon={<CircleSlashIcon />} label="Timeout">
            {job.timeoutMin}m
          </Fact>
        )}
      </div>

      {running && (
        <div
          role="progressbar"
          aria-label={`${job.name} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          className="h-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {job.reusedFromRunId && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <RecycleIcon className="size-3.5 shrink-0" />
          Carried over from{" "}
          <Link
            href={`/cicd/runs/${job.reusedFromRunId}?job=${job.id}`}
            className="font-mono text-foreground underline-offset-4 hover:underline"
          >
            {job.reusedFromRunId}
          </Link>
          : this attempt re-ran only the failed jobs and kept this result.
        </p>
      )}
      {softFailed && (
        <p className="flex items-center gap-1.5 text-xs text-warning-text">
          <TriangleAlertIcon className="size-3.5 shrink-0" />
          This job may fail without failing the run.
        </p>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Gate                                                                        */
/* -------------------------------------------------------------------------- */

function GateCard({ run, job }: { run: PipelineRun; job: RunJob }) {
  const env = environmentStore.use().find((e) => e.id === job.environmentId)
  const approved = job.approvals.filter((a) => a.status === "Approved").length
  const waiting = job.status === "Waiting approval"
  const groups = env ? approverGroupNames(env.protection.approverGroupIds) : []
  const open = Math.max(0, job.requiredApprovals - job.approvals.length)
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border p-3",
        waiting ? "border-warning/40 bg-warning/5" : "bg-muted/20"
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <ShieldCheckIcon
          className={cn(
            "size-4 shrink-0",
            waiting ? "text-warning-text" : "text-muted-foreground"
          )}
        />
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm font-medium">
            {approved} of {job.requiredApprovals}{" "}
            {job.requiredApprovals === 1 ? "approval" : "approvals"}
          </p>
          <p className="text-xs text-muted-foreground">
            {groups.length
              ? `Approvers: ${groups.join(", ")}`
              : "Anyone with access to the pipeline can approve"}
            {env?.protection.preventSelfApproval ? " · no self-approval" : ""}
            {env?.protection.waitTimerMin
              ? ` · ${env.protection.waitTimerMin}m wait timer after approval`
              : ""}
          </p>
        </div>
        {waiting && <GateActions run={run} job={job} size="sm" />}
      </div>
      {(job.approvals.length > 0 || waiting) && (
        <ul className="flex flex-col divide-y divide-border/70 border-t border-border/70">
          {job.approvals.map((a) => (
            <li
              key={`${a.userId}-${a.at}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
            >
              <UserChip userId={a.userId} size="xs" />
              <span
                className={cn(
                  "text-xs font-medium",
                  a.status === "Approved"
                    ? "text-success-text"
                    : "text-danger-text"
                )}
              >
                {a.status}
              </span>
              <TimeAgo iso={a.at} className="text-xs text-muted-foreground" />
              {a.comment && (
                <p className="basis-full pl-6.5 text-xs text-muted-foreground">
                  “{a.comment}”
                </p>
              )}
            </li>
          ))}
          {waiting &&
            Array.from({ length: open }).map((_, i) => (
              <li
                key={`open-${i}`}
                className="flex items-center gap-2 py-2 text-xs text-muted-foreground"
              >
                <span
                  aria-hidden
                  className="size-5 rounded-full border border-dashed border-muted-foreground/50"
                />
                Waiting for an approver
              </li>
            ))}
        </ul>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Panel                                                                       */
/* -------------------------------------------------------------------------- */

const idleIcon: Partial<Record<RunJob["status"], React.ReactNode>> = {
  Skipped: <SkipForwardIcon />,
  Canceled: <CircleSlashIcon />,
  Pending: <HourglassIcon />,
  Queued: <HourglassIcon />,
}

const idleTitle: Partial<Record<RunJob["status"], string>> = {
  Skipped: "This job was skipped",
  Canceled: "Canceled before it started",
  Pending: "Not started yet",
  Queued: "Queued for a runner",
}

/** Job rail, job header and log for the selected job of a run. */
export function JobPanel({
  run,
  selectedId,
  nav,
}: {
  run: PipelineRun
  selectedId: string | undefined
  nav: RunNav
}) {
  const jobs = runJobs(run)
  const job = jobs.find((j) => j.id === selectedId) ?? jobs[0]

  if (!job)
    return (
      <EmptyState
        title="This run has no jobs"
        description="The pipeline definition produced no jobs for this ref."
      />
    )

  const hasOutput = job.steps.some(
    (s) => s.status !== "Pending" && s.status !== "Skipped"
  )
  const blocked = jobBlockedReason(run, job)

  return (
    <div className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-6">
      <JobRail run={run} selectedId={job.id} onSelect={nav.openJob} />
      <div className="flex min-w-0 flex-col gap-4">
        <JobHeader run={run} job={job} />
        {job.manual && <GateCard run={run} job={job} />}
        {blocked && (
          <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning-text">
            <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {blocked} The job stays queued until the environment is released.{" "}
              <Link
                href={`/cicd/environments?env=${job.environmentId}`}
                className="font-medium underline underline-offset-4"
              >
                Open the environment
              </Link>
            </span>
          </p>
        )}
        {hasOutput ? (
          <LogViewer
            key={job.id}
            run={run}
            job={job}
            line={nav.line}
            onLineChange={nav.setLine}
          />
        ) : (
          <EmptyState
            size="sm"
            icon={idleIcon[job.status]}
            title={idleTitle[job.status] ?? "No output yet"}
            description={
              blocked ??
              idleJobReason(run, job) ??
              "The job has not written any output."
            }
          />
        )}
      </div>
    </div>
  )
}
