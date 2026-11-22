"use client"

import { useUrlParam } from "../use-url-state"
import { waitingGate } from "@/lib/data/cicd"
import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  ArrowRightIcon,
  CheckIcon,
  LockIcon,
  PlayIcon,
  RadioTowerIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { EmptyState } from "@/components/shared/empty-state"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  describeBlocked,
  jobBlockedReason,
  startRun,
} from "@/features/cicd/engine"
import {
  BranchChip,
  DurationText,
  LiveDot,
  LiveDuration,
  MonoTag,
  RunStatusIcon,
  StageDots,
  TimeAgo,
  TriggerChip,
  formatSeconds,
  pipelineKindIcon,
} from "@/features/cicd/kit"
import {
  jobStartedAt,
  runActiveSec,
  runJobs,
  type CicdEnvironment,
  type CicdFreezeWindow,
  type Pipeline,
  type PipelineRun,
  type Repository,
} from "@/lib/data/cicd"

import { CancelRunDialog, GateDialog } from "./gate-dialog"
import { runProgress, runningJobs, sortInFlight } from "./selectors"

/** What the run is doing right now, as one line. */
function Activity({
  run,
  environments,
}: {
  run: PipelineRun
  environments: CicdEnvironment[]
}) {
  if (run.status === "Waiting approval") {
    const gate = waitingGate(run)
    const env = environments.find((e) => e.id === gate?.environmentId)
    const approved =
      gate?.approvals.filter((a) => a.status === "Approved").length ?? 0
    return (
      <span className="truncate">
        <span className="font-medium text-foreground">{gate?.name}</span>
        {env ? ` for ${env.name}` : ""} ·{" "}
        <span className="tabular-nums">
          {approved} of {gate?.requiredApprovals ?? 1} approvals
        </span>
      </span>
    )
  }
  if (run.status === "Queued") {
    const first = runJobs(run).find((j) => !j.needs.length && !j.manual)
    return (
      <span className="truncate">
        Waiting for a runner
        {first ? (
          <>
            {" "}
            · <span className="font-mono text-2xs">{first.runnerLabel}</span>
          </>
        ) : null}
      </span>
    )
  }
  const held = runJobs(run)
    .map((job) => jobBlockedReason(run, job))
    .find(Boolean)
  const active = runningJobs(run)
  if (!active.length && held)
    return (
      <span className="flex min-w-0 items-center gap-1 text-warning-text">
        <LockIcon className="size-3 shrink-0" />
        <span className="truncate">{held}</span>
      </span>
    )
  const lead = active[0]
  if (!lead) return <span className="truncate">Starting the next job</span>
  return (
    <span className="truncate">
      <span className="font-medium text-foreground">{lead.name}</span>
      {active.length > 1 ? ` +${active.length - 1}` : ""} ·{" "}
      <span className="tabular-nums">
        {formatSeconds(lead.elapsedSec)} of ~{formatSeconds(lead.durationSec)}
      </span>
    </span>
  )
}

function Clock({ run }: { run: PipelineRun }) {
  if (run.status === "Queued")
    return (
      <>
        queued <LiveDuration since={run.queuedAt} />
      </>
    )
  if (run.status === "Waiting approval") {
    const gate = waitingGate(run)
    const since = gate ? jobStartedAt(run, gate) : undefined
    return since ? (
      <>
        waiting <LiveDuration since={since} />
      </>
    ) : (
      <>waiting</>
    )
  }
  return <DurationText seconds={runActiveSec(run)} />
}

/** Memoised on the run object: parked and queued runs skip engine ticks. */
const FlightRow = React.memo(function FlightRow({
  run,
  pipeline,
  environments,
  onApprove,
  onCancel,
}: {
  run: PipelineRun
  pipeline?: Pipeline
  environments: CicdEnvironment[]
  onApprove: (runId: string) => void
  onCancel: (runId: string) => void
}) {
  const waiting = run.status === "Waiting approval"
  const progress = runProgress(run)
  const label = `${pipeline?.name ?? run.pipelineId} #${run.number}`
  const actorId = run.trigger.actorId ?? run.commit.authorId
  return (
    <li
      data-run={run.id}
      data-status={run.status}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 px-(--card-spacing) py-3 @4xl/flight:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto]"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <RunStatusIcon status={run.status} className="mt-0.5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <Link
              href={`/cicd/runs/${run.id}`}
              className="truncate font-medium underline-offset-4 outline-none hover:underline focus-visible:underline"
            >
              {pipeline?.name ?? run.pipelineId}
            </Link>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              #{run.number}
              {run.attempt > 1 ? ` · attempt ${run.attempt}` : ""}
            </span>
            {run.version && (
              <MonoTag
                value={run.version}
                className="hidden shrink-0 @md/flight:inline-flex"
              />
            )}
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <BranchChip
              branch={run.branch}
              pullRequest={run.pullRequest?.number}
              className="max-w-32 shrink-0"
            />
            <span className="truncate">
              {run.pullRequest?.title ?? run.commit.message}
            </span>
          </div>
        </div>
      </div>

      <div className="order-3 col-span-2 flex min-w-0 flex-col gap-1.5 pl-6.5 @4xl/flight:order-none @4xl/flight:col-span-1 @4xl/flight:pl-0">
        <div className="flex min-w-0 items-center gap-2.5">
          <StageDots stages={run.stages} size="md" />
          <p className="flex min-w-0 flex-1 text-xs text-muted-foreground">
            <Activity run={run} environments={environments} />
          </p>
          <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            <Clock run={run} />
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`${label} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="h-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none",
              waiting
                ? "bg-warning"
                : run.status === "Queued"
                  ? "bg-muted-foreground/40"
                  : "bg-brand"
            )}
            style={{ width: `${Math.max(2, progress * 100)}%` }}
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-1.5">
        {actorId ? (
          <UserChip
            userId={actorId}
            size="xs"
            hideName
            className="hidden @sm/flight:inline-flex"
          />
        ) : (
          <TriggerChip kind={run.trigger.kind} variant="icon" />
        )}
        {waiting && (
          <Button
            size="sm"
            onClick={() => onApprove(run.id)}
            aria-label={`Review ${label}`}
          >
            <CheckIcon /> Approve
          </Button>
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Cancel ${label}`}
                onClick={() => onCancel(run.id)}
                className="text-muted-foreground hover:text-destructive"
              />
            }
          >
            <XIcon />
          </TooltipTrigger>
          <TooltipContent>Cancel run</TooltipContent>
        </Tooltip>
      </div>
    </li>
  )
})

function RunPipelineMenu({
  pipelines,
  repositories,
  variant = "outline",
}: {
  pipelines: Pipeline[]
  repositories: Repository[]
  variant?: "outline" | "default"
}) {
  const start = (pipeline: Pipeline) => {
    const result = startRun(pipeline.id)
    if (!result.ok) {
      toast.error(`Could not start ${pipeline.name}`, {
        description: describeBlocked(result.blocked),
      })
      return
    }
    const run = result.value
    toast.success(`Started ${pipeline.name} #${run.number}`, {
      description: `Queued on ${run.branch} at ${run.commit.sha.slice(0, 7)}. It appears under In flight now.`,
    })
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant={variant} size="sm" />}>
        <PlayIcon /> Run pipeline
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-80 w-72 overflow-y-auto"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            Start a run on the default branch
          </DropdownMenuLabel>
          {pipelines.map((p) => {
            const Icon = pipelineKindIcon(p.kind)
            const repo = repositories.find((r) => r.id === p.repoId)
            return (
              <DropdownMenuItem
                key={p.id}
                disabled={!p.enabled}
                onClick={() => start(p)}
              >
                <Icon />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {p.enabled ? (repo?.defaultBranch ?? "main") : "Paused"}
                </span>
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Runs that are queued, running or parked at a gate, with live stage
 * progress and the two actions a person takes from here: approve and cancel.
 */
export function InFlightPanel({
  runs,
  pipelines,
  repositories,
  environments,
  freezeWindows,
  className,
}: {
  runs: PipelineRun[]
  pipelines: Pipeline[]
  repositories: Repository[]
  environments: CicdEnvironment[]
  freezeWindows: CicdFreezeWindow[]
  className?: string
}) {
  const [approveId, setApproveId] = useUrlParam("approve")
  const [cancelId, setCancelId] = React.useState<string | null>(null)
  const pipelineOf = (run?: PipelineRun) =>
    pipelines.find((p) => p.id === run?.pipelineId)

  const active = sortInFlight(
    runs.filter(
      (r) =>
        r.status === "Running" ||
        r.status === "Queued" ||
        r.status === "Waiting approval"
    )
  )
  const count = (status: PipelineRun["status"]) =>
    active.filter((r) => r.status === status).length
  const running = count("Running")
  const queued = count("Queued")
  const waiting = count("Waiting approval")
  const finished = runs
    .filter((r) => r.finishedAt && r.status !== "Skipped")
    .sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""))
    .slice(0, 3)

  const approveRun = active.find(
    (r) => r.id === approveId && r.status === "Waiting approval"
  )
  const cancelTarget = active.find((r) => r.id === cancelId)

  return (
    <Card className={cn("@container/flight gap-0", className)}>
      <CardHeader className="border-b">
        <CardTitle className="flex items-center gap-2.5">
          In flight now
          {running > 0 && <LiveDot label={`${running} running`} />}
        </CardTitle>
        <CardDescription className="tabular-nums">
          {active.length
            ? `${queued} queued · ${waiting} waiting on approval`
            : "No run is queued, running or waiting"}
        </CardDescription>
        <CardAction>
          <RunPipelineMenu pipelines={pipelines} repositories={repositories} />
        </CardAction>
      </CardHeader>

      {active.length ? (
        <ul className="divide-y">
          {active.map((run) => (
            <FlightRow
              key={run.id}
              run={run}
              pipeline={pipelineOf(run)}
              environments={environments}
              onApprove={setApproveId}
              onCancel={setCancelId}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          bare
          size="sm"
          icon={<RadioTowerIcon />}
          title="Nothing in flight"
          description="Every run has finished. Start one to watch it move through its stages here."
          action={
            <RunPipelineMenu
              pipelines={pipelines}
              repositories={repositories}
              variant="default"
            />
          }
          className="flex-1"
        />
      )}

      <CardFooter className="mt-auto flex-wrap gap-x-4 gap-y-1.5">
        <span className="shrink-0 eyebrow">Just finished</span>
        <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
          {finished.map((run) => (
            <li key={run.id} className="min-w-0">
              <Link
                href={`/cicd/runs/${run.id}`}
                className="group/fin flex min-w-0 items-center gap-1.5 rounded-sm text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                <RunStatusIcon status={run.status} className="size-3.5" />
                <span className="truncate text-foreground group-hover/fin:underline">
                  {pipelineOf(run)?.name ?? run.pipelineId}
                </span>
                <TimeAgo
                  iso={run.finishedAt ?? run.queuedAt}
                  className="hidden shrink-0 text-muted-foreground sm:inline"
                />
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href="/cicd/runs"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-foreground underline-offset-4 hover:underline"
        >
          All runs <ArrowRightIcon className="size-3" />
        </Link>
      </CardFooter>

      <GateDialog
        run={approveRun}
        pipeline={pipelineOf(approveRun)}
        environments={environments}
        freezeWindows={freezeWindows}
        onClose={() => setApproveId(null)}
      />
      <CancelRunDialog
        run={cancelTarget}
        pipeline={pipelineOf(cancelTarget)}
        onClose={() => setCancelId(null)}
      />
    </Card>
  )
}
