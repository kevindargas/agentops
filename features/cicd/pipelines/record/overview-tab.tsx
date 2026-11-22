"use client"

import { useUrlParam } from "../../use-url-state"
import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  ArrowRightIcon,
  GaugeIcon,
  HourglassIcon,
  LightbulbIcon,
  PlayIcon,
  TimerIcon,
  TriangleAlertIcon,
  WorkflowIcon,
} from "lucide-react"

import { ChartCard } from "@/components/charts/chart-card"
import { CHART_HEIGHT } from "@/components/charts/chart-primitives"
import { StackedBarChart } from "@/components/charts/stacked-bar-chart"
import { RecordLayout } from "@/components/record/record-layout"
import { RecordSection } from "@/components/record/record-section"
import { DetailList } from "@/components/shared/detail-list"
import { EmptyState } from "@/components/shared/empty-state"
import { MetricTile } from "@/components/shared/metric-tile"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  describeTrigger,
  pipelineJobs,
  runActiveSec,
  type Pipeline,
  type PipelineRun,
  type PipelineStats,
  type Repository,
} from "@/lib/data/cicd"
import { formatDate } from "@/lib/format"
import {
  BranchChip,
  CommitRef,
  DurationText,
  EnvChip,
  FailureBadge,
  JobKindIcon,
  PipelineGraph,
  RunHistoryStrip,
  RunStatusIcon,
  StageDots,
  TimeAgo,
  TriggerChip,
  formatSeconds,
} from "../../kit"
import { environmentStore, pipelineStore } from "../../store"
import type { PipelineTab } from "../reserved"
import {
  findBottleneck,
  jobInsights,
  stageDurations,
  type Bottleneck,
  type JobInsight,
} from "../selectors"
import { JobDetail } from "./job-detail"

const bottleneckIcon: Record<Bottleneck["kind"], React.ReactNode> = {
  gate: <HourglassIcon />,
  queue: <TimerIcon />,
  job: <GaugeIcon />,
  failures: <TriangleAlertIcon />,
}

/** Overview: the definition graph, where the time goes, and recent runs. */
export function OverviewTab({
  pipeline,
  repo,
  runs,
  stats,
  onTab,
  onRun,
}: {
  pipeline: Pipeline
  repo: Repository | undefined
  runs: PipelineRun[]
  stats: PipelineStats
  onTab: (tab: PipelineTab) => void
  onRun: () => void
}) {
  const [jobParam, setJob] = useUrlParam("job")
  const jobs = pipelineJobs(pipeline)
  const selected = jobs.find((j) => j.id === jobParam)
  const insights = React.useMemo(
    () => jobInsights(pipeline, runs),
    [pipeline, runs]
  )
  const bottleneck = React.useMemo(
    () =>
      findBottleneck(pipeline, runs, stats.p50DurationSec, stats.avgQueueSec),
    [pipeline, runs, stats.p50DurationSec, stats.avgQueueSec]
  )
  const stageRows = React.useMemo(
    () => stageDurations(pipeline, runs),
    [pipeline, runs]
  )
  const pipelines = pipelineStore.use()
  const envs = environmentStore.use()
  const targets = [...new Set(jobs.map((j) => j.environmentId).filter(Boolean))]
    .map((id) => envs.find((e) => e.id === id))
    .filter((e) => e !== undefined)
  const gates = jobs.filter((j) => j.manual).length

  return (
    <RecordLayout
      aside={
        <>
          <RecordSection title="Health" size="sm">
            <div className="flex flex-col gap-3">
              <div>
                <RunHistoryStrip
                  runs={runs}
                  count={24}
                  fluid
                  scaleSec={stats.p95DurationSec || undefined}
                  className="h-10"
                />
                <p className="mt-1.5 flex justify-between text-2xs text-muted-foreground">
                  <span>
                    {runs.length === 0
                      ? "No runs yet"
                      : runs.length === 1
                        ? "1 run"
                        : `Last ${Math.min(24, runs.length)} runs`}
                  </span>
                  <span>bar height is duration</span>
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <MetricTile
                  label="Success · 7d"
                  value={
                    stats.successRate7d === null
                      ? "–"
                      : Math.round(stats.successRate7d)
                  }
                  unit={stats.successRate7d === null ? undefined : "%"}
                  tone={
                    stats.successRate7d === null
                      ? undefined
                      : stats.successRate7d >= 90
                        ? undefined
                        : stats.successRate7d >= 75
                          ? "warning"
                          : "danger"
                  }
                  hint={`${stats.runs7d} ${stats.runs7d === 1 ? "run" : "runs"}`}
                />
                <MetricTile
                  label="Success · 30d"
                  value={
                    stats.successRate30d === null
                      ? "–"
                      : Math.round(stats.successRate30d)
                  }
                  unit={stats.successRate30d === null ? undefined : "%"}
                  hint={`${stats.runs30d} ${stats.runs30d === 1 ? "run" : "runs"}`}
                />
                <MetricTile
                  label="Duration p50"
                  value={
                    stats.p50DurationSec
                      ? formatSeconds(stats.p50DurationSec)
                      : "–"
                  }
                  hint={
                    stats.p95DurationSec
                      ? `p95 ${formatSeconds(stats.p95DurationSec)}`
                      : "No finished run"
                  }
                />
                <MetricTile
                  label="Queue"
                  value={formatSeconds(stats.avgQueueSec)}
                  hint="average wait for a runner"
                />
              </div>
              {stats.failureStreak > 0 && (
                <p className="text-xs text-danger-text">
                  {stats.failureStreak === 1
                    ? "The last finished run failed."
                    : `The last ${stats.failureStreak} finished runs failed.`}
                </p>
              )}
            </div>
          </RecordSection>

          <RecordSection title="Details" size="sm">
            <DetailList
              variant="rows"
              dense
              items={[
                {
                  label: "Triggers",
                  value: pipeline.triggers.length ? (
                    <span className="flex flex-col gap-1">
                      {pipeline.triggers.map((t) => (
                        <TriggerChip
                          key={t.kind}
                          kind={t.kind}
                          variant="plain"
                          label={describeTrigger(t, pipelines)}
                        />
                      ))}
                    </span>
                  ) : (
                    <span className="text-warning-text">None</span>
                  ),
                },
                {
                  label: "Shape",
                  value: `${jobs.length} jobs in ${pipeline.stages.length} stages${gates ? `, ${gates} approval ${gates === 1 ? "gate" : "gates"}` : ""}`,
                },
                ...(targets.length
                  ? [
                      {
                        label: "Deploys to",
                        value: (
                          <span className="flex flex-wrap gap-1">
                            {targets.map((env) => (
                              <Link
                                key={env.id}
                                href={`/cicd/environments?env=${env.id}`}
                              >
                                <EnvChip
                                  name={env.name}
                                  tier={env.tier}
                                  locked={Boolean(env.lock)}
                                  size="sm"
                                />
                              </Link>
                            ))}
                          </span>
                        ),
                      },
                    ]
                  : []),
                {
                  label: "Concurrency",
                  value:
                    pipeline.concurrency.policy === "cancel"
                      ? "Newer run cancels the older"
                      : pipeline.concurrency.policy === "queue"
                        ? `Queue, ${pipeline.concurrency.limit} at a time`
                        : `Parallel, up to ${pipeline.concurrency.limit}`,
                },
                {
                  label: "Retention",
                  value: `Logs ${pipeline.retention.logsDays} d · artifacts ${pipeline.retention.artifactsDays} d`,
                },
                {
                  label: "Owner",
                  value: <UserChip userId={pipeline.ownerId} size="xs" />,
                },
                {
                  label: "Language",
                  value: repo?.language ?? "Unknown",
                },
                { label: "Created", value: formatDate(pipeline.createdAt) },
                {
                  label: "Updated",
                  value: <TimeAgo iso={pipeline.updatedAt} />,
                },
              ]}
            />
          </RecordSection>
        </>
      }
    >
      <RecordSection
        title="Definition"
        description="Stages run left to right. Select a job to see how it is defined."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setJob(null)
              onTab("config")
            }}
          >
            Edit
          </Button>
        }
        contentClassName="flex min-w-0 flex-col gap-3"
      >
        <PipelineGraph
          pipeline={pipeline}
          selectedJobId={selected?.id ?? null}
          onSelectJob={(id) => setJob(id === selected?.id ? null : id)}
          ariaLabel={`Stages and jobs of ${pipeline.name}`}
          jobNote={(id) =>
            bottleneck?.jobId === id ? "Bottleneck of this pipeline" : undefined
          }
        />
        {selected && (
          <JobDetail
            pipeline={pipeline}
            job={selected}
            insight={insights.find((i) => i.defId === selected.id)}
            onClose={() => setJob(null)}
            onEdit={() => onTab("config")}
          />
        )}
      </RecordSection>

      {bottleneck && (
        <BottleneckCallout
          bottleneck={bottleneck}
          onShow={bottleneck.jobId ? () => setJob(bottleneck.jobId) : undefined}
        />
      )}

      {runs.length === 0 ? (
        <EmptyState
          icon={<WorkflowIcon />}
          title="No runs yet"
          description="Insights appear after the first run finishes. Start one by hand or wait for a trigger."
          action={
            <Button size="sm" onClick={onRun} disabled={!pipeline.enabled}>
              <PlayIcon /> Run pipeline
            </Button>
          }
        />
      ) : (
        <>
          {stageRows.length === 0 ? (
            <EmptyState
              size="sm"
              icon={<TimerIcon />}
              title="Waiting for the first finished run"
              description="Where the time goes and which jobs fail show up here as soon as a run succeeds or fails."
            />
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              <ChartCard
                title="Job time by stage"
                description={`Minutes of job time per stage, last ${stageRows.length} finished runs. Approval waits are not counted.`}
              >
                <StackedBarChart
                  data={stageRows}
                  xKey="label"
                  height={CHART_HEIGHT.md}
                  maxBarSize={22}
                  series={pipeline.stages.slice(0, 8).map((s, i) => ({
                    key: s.id,
                    label: s.name,
                    color: `var(--chart-${i + 1})`,
                  }))}
                  valueFormatter={(v) => `${v.toFixed(1)} min`}
                />
              </ChartCard>
              <JobRanking
                insights={insights}
                highlight={bottleneck?.jobId}
                selectedId={selected?.id}
                onSelect={setJob}
              />
            </div>
          )}

          <RecordSection
            title="Recent runs"
            count={runs.length}
            action={
              <Button variant="ghost" size="sm" onClick={() => onTab("runs")}>
                All runs <ArrowRightIcon />
              </Button>
            }
            contentClassName="px-0"
          >
            <ul className="divide-y border-t">
              {runs.slice(0, 6).map((run) => (
                <RecentRun key={run.id} run={run} />
              ))}
            </ul>
          </RecordSection>
        </>
      )}
    </RecordLayout>
  )
}

function BottleneckCallout({
  bottleneck,
  onShow,
}: {
  bottleneck: Bottleneck
  onShow?: () => void
}) {
  return (
    <section
      aria-label="Bottleneck"
      className="grid gap-x-5 gap-y-3 rounded-xl border bg-card p-4 ring-1 ring-foreground/5 md:grid-cols-[auto_minmax(0,1fr)_auto]"
    >
      <div className="flex items-center gap-3 md:flex-col md:items-start md:gap-1 md:border-r md:pr-5">
        <span className="flex size-8 items-center justify-center rounded-lg bg-warning/15 text-warning-text [&_svg]:size-4">
          {bottleneckIcon[bottleneck.kind]}
        </span>
        <div>
          <p className="text-2xl leading-none font-semibold tracking-tight tabular-nums md:mt-2">
            {formatSeconds(bottleneck.costSec)}
          </p>
          <p className="mt-1 text-2xs text-muted-foreground">
            {bottleneck.kind === "gate"
              ? `${bottleneck.sharePct}% of wall time`
              : bottleneck.kind === "failures"
                ? "lost per run, on average"
                : `${bottleneck.sharePct}% of a typical run`}
          </p>
        </div>
      </div>
      <div className="min-w-0">
        <p className="eyebrow">Bottleneck</p>
        <h3 className="mt-1 text-sm font-medium">{bottleneck.headline}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {bottleneck.detail}
        </p>
        <p className="mt-2.5 flex items-start gap-1.5 text-sm">
          <LightbulbIcon className="mt-0.5 size-3.5 shrink-0 text-warning-text" />
          <span>{bottleneck.suggestion}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-2 md:flex-col md:items-stretch">
        {onShow && (
          <Button variant="outline" size="sm" onClick={onShow}>
            Show in graph
          </Button>
        )}
        {bottleneck.href && (
          <Button
            variant="ghost"
            size="sm"
            render={<Link href={bottleneck.href} />}
          >
            {bottleneck.hrefLabel} <ArrowRightIcon />
          </Button>
        )}
      </div>
    </section>
  )
}

/** Jobs ranked by average duration, with their failure rate alongside. */
function JobRanking({
  insights,
  highlight,
  selectedId,
  onSelect,
}: {
  insights: JobInsight[]
  highlight?: string
  selectedId?: string
  onSelect: (jobId: string) => void
}) {
  const ranked = [...insights]
    .filter((j) => j.executions > 0)
    .sort((a, b) => b.avgSec - a.avgSec)
  const max = Math.max(1, ...ranked.map((j) => j.avgSec))
  return (
    <ChartCard
      title="Slowest and most failing jobs"
      description="Average duration of successful executions and the share that failed, last 30 finished runs."
      contentClassName="gap-0"
    >
      {ranked.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          No finished job yet.
        </p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          <li
            aria-hidden
            className="grid grid-cols-[minmax(0,1fr)_3.75rem_3rem] gap-3 px-2 pb-1.5 text-2xs text-muted-foreground"
          >
            <span>Job</span>
            <span className="text-right">Avg</span>
            <span className="text-right">Failed</span>
          </li>
          {ranked.slice(0, 8).map((job) => (
            <li key={job.defId}>
              <button
                type="button"
                onClick={() => onSelect(job.defId)}
                aria-pressed={selectedId === job.defId}
                aria-label={`${job.name}: average ${formatSeconds(job.avgSec)}, ${job.failRatePct}% failed`}
                className={cn(
                  "grid w-full grid-cols-[minmax(0,1fr)_3.75rem_3rem] items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50",
                  selectedId === job.defId && "bg-muted/60"
                )}
              >
                <span className="min-w-0">
                  <span className="flex min-w-0 items-center gap-1.5 text-xs">
                    <JobKindIcon
                      kind={job.kind}
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                    <span className="truncate font-medium">{job.name}</span>
                    {highlight === job.defId && (
                      <span className="shrink-0 rounded-sm bg-warning/15 px-1 text-3xs font-medium text-warning-text">
                        bottleneck
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block h-1.5 rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-chart-1"
                      style={{
                        width: `${Math.max(2, (job.avgSec / max) * 100)}%`,
                      }}
                    />
                  </span>
                </span>
                <span className="text-right text-xs font-medium tabular-nums">
                  {formatSeconds(job.avgSec)}
                </span>
                <span
                  className={cn(
                    "text-right text-xs tabular-nums",
                    job.failRatePct >= 10
                      ? "font-medium text-danger-text"
                      : job.failRatePct > 0
                        ? "text-warning-text"
                        : "text-muted-foreground"
                  )}
                >
                  {job.failRatePct ? `${job.failRatePct}%` : "0%"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  )
}

function RecentRun({ run }: { run: PipelineRun }) {
  return (
    <li className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-(--card-spacing) py-2.5 transition-colors hover:bg-muted/40">
      <RunStatusIcon status={run.status} />
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={`/cicd/runs/${run.id}`}
            className="shrink-0 font-mono text-xs font-medium after:absolute after:inset-0"
          >
            #{run.number}
            {run.attempt > 1 && (
              <span className="text-muted-foreground">.{run.attempt}</span>
            )}
          </Link>
          <span className="truncate text-sm">
            {run.pullRequest?.title ?? run.commit.message}
          </span>
        </div>
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <BranchChip
            branch={run.branch}
            pullRequest={run.pullRequest?.number}
          />
          <CommitRef
            sha={run.commit.sha}
            authorId={run.commit.authorId}
            copyable={false}
            className="relative"
          />
          <TriggerChip kind={run.trigger.kind} variant="plain" />
          {run.failure && (
            <FailureBadge category={run.failure.category} size="sm" />
          )}
        </div>
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:col-start-3 sm:flex-col sm:items-end sm:gap-1">
        <StageDots stages={run.stages} size="sm" className="relative" />
        <span className="whitespace-nowrap text-muted-foreground tabular-nums">
          <DurationText seconds={runActiveSec(run) || undefined} /> ·{" "}
          <TimeAgo iso={run.queuedAt} />
        </span>
      </div>
    </li>
  )
}
