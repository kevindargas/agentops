"use client"

import * as React from "react"
import { cn } from "cn"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { isJobDone, type PipelineRun } from "@/lib/data/cicd"

import {
  JobStatusIcon,
  KitMotion,
  formatSeconds,
  jobStatusTone,
  toneFill,
} from "../kit"
import { timelineModel, type TimelineRow } from "./selectors"

const GRID =
  "grid grid-cols-[minmax(12rem,17rem)_minmax(0,1fr)_4.5rem] items-center gap-3"

/** Diagonal hatch in a semantic colour, for time spent parked at a gate. */
const hatch = (token: string) => ({
  backgroundImage: `repeating-linear-gradient(135deg, color-mix(in oklch, var(${token}) 60%, transparent) 0 3px, transparent 3px 7px)`,
})

function LegendSwatch({
  children,
  label,
}: {
  children: React.ReactNode
  label: string
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="relative inline-flex h-3 w-6 items-center">
        {children}
      </span>
      {label}
    </span>
  )
}

function rowSummary(row: TimelineRow) {
  const { job } = row
  if (row.start === undefined)
    return job.status === "Skipped" ? "Skipped" : job.status
  if (row.estimated)
    return `Expected to start at +${formatSeconds(row.start)}, about ${formatSeconds(job.durationSec)}`
  const parts = [`Started at +${formatSeconds(row.start)}`]
  if (job.manual)
    parts.push(
      `${job.status === "Waiting approval" ? "waiting" : "waited"} ${formatSeconds((row.ranEnd ?? row.start) - row.start)}`
    )
  else {
    if (job.queuedSec > 0) parts.push(`queued ${formatSeconds(job.queuedSec)}`)
    parts.push(
      isJobDone(job)
        ? `ran ${formatSeconds(job.durationSec)}`
        : `running ${formatSeconds(job.elapsedSec)} of about ${formatSeconds(job.durationSec)}`
    )
  }
  return parts.join(" · ")
}

/**
 * Job timeline of a run: one row per job on a shared time axis, queue wait
 * drawn thin ahead of the run bar, projected bars for jobs that have not
 * started, long gate waits compressed and hatched, and the critical path
 * (the chain of jobs that decides when the run ends) outlined.
 */
export function RunTimeline({
  run,
  selectedJobId,
  onSelectJob,
}: {
  run: PipelineRun
  selectedJobId?: string
  onSelectJob: (jobId: string) => void
}) {
  const model = timelineModel(run)
  const pct = (sec: number) => `${model.position(sec) * 100}%`
  const span = (from: number, to: number, min = 0.6) =>
    `${Math.max(min, (model.position(to) - model.position(from)) * 100)}%`
  const critical = model.rows.filter((r) => r.critical)
  const anyQueue = model.rows.some((r) => !r.job.manual && r.job.queuedSec > 2)
  const anyEstimate = model.rows.some(
    (r) => r.estimated || (r.expectedEnd ?? 0) > (r.ranEnd ?? Infinity)
  )
  const anyGate = model.rows.some((r) => r.job.manual && r.start !== undefined)

  return (
    <div className="flex flex-col gap-3">
      <KitMotion />
      <div className="overflow-x-auto rounded-lg border">
        <div className="min-w-[42rem]">
          <div
            className={cn(
              GRID,
              "border-b bg-muted/40 px-3 py-2 text-2xs font-medium tracking-wide text-muted-foreground uppercase"
            )}
          >
            <span>Job</span>
            <span className="relative h-3.5">
              {model.ticks.map((t) => (
                <span
                  key={t.at}
                  className={cn(
                    "absolute top-0 font-mono text-3xs tracking-normal whitespace-nowrap normal-case tabular-nums",
                    t.at === 0
                      ? "translate-x-0"
                      : t.at === 1
                        ? "-translate-x-full"
                        : "-translate-x-1/2"
                  )}
                  style={{ left: `${t.at * 100}%` }}
                >
                  {t.sec === 0 ? "0s" : formatSeconds(t.sec)}
                </span>
              ))}
            </span>
            <span className="text-right">Time</span>
          </div>

          <ol>
            {run.stages.map((stage) => (
              <li key={stage.id}>
                <ol className="divide-y divide-border/60 border-b last:border-b-0">
                  {model.rows
                    .filter((r) => r.stageId === stage.id)
                    .map((row, i) => {
                      const { job } = row
                      const tone = jobStatusTone(job.status)
                      const softFailed =
                        job.status === "Failed" && job.allowFailure
                      const selected = job.id === selectedJobId
                      const running = job.status === "Running"
                      return (
                        <li key={job.id}>
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <button
                                  type="button"
                                  onClick={() => onSelectJob(job.id)}
                                  aria-label={`${job.name}: ${job.status}. ${rowSummary(row)}. Open log.`}
                                  className={cn(
                                    GRID,
                                    "w-full px-3 py-1.5 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset",
                                    selected && "bg-muted/60"
                                  )}
                                />
                              }
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  className={cn(
                                    "w-20 shrink-0 truncate text-2xs tracking-wide text-muted-foreground uppercase",
                                    i > 0 && "invisible"
                                  )}
                                >
                                  {stage.name}
                                </span>
                                <JobStatusIcon
                                  status={job.status}
                                  glyph={softFailed ? "soft-failed" : undefined}
                                  decorative
                                  className="size-3.5 shrink-0"
                                />
                                <span
                                  className={cn(
                                    "truncate text-sm",
                                    row.critical && "font-medium",
                                    row.start === undefined &&
                                      "text-muted-foreground"
                                  )}
                                >
                                  {job.name}
                                </span>
                              </span>

                              <span className="relative block h-5">
                                {/* gridlines */}
                                {model.ticks.slice(1, -1).map((t) => (
                                  <span
                                    key={t.at}
                                    aria-hidden
                                    className="absolute inset-y-0 w-px bg-border/60"
                                    style={{ left: `${t.at * 100}%` }}
                                  />
                                ))}
                                {row.start !== undefined && (
                                  <>
                                    {/* queue wait */}
                                    {!job.manual &&
                                      row.queueStart !== undefined &&
                                      row.start - row.queueStart > 0 && (
                                        <span
                                          aria-hidden
                                          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted-foreground/35"
                                          style={{
                                            left: pct(row.queueStart),
                                            width: span(
                                              row.queueStart,
                                              row.start,
                                              0
                                            ),
                                          }}
                                        />
                                      )}
                                    {/* expected remainder or projection */}
                                    {row.expectedEnd !== undefined &&
                                      (row.estimated ||
                                        row.expectedEnd > (row.ranEnd ?? 0)) &&
                                      !job.manual && (
                                        <span
                                          aria-hidden
                                          className={cn(
                                            "absolute top-1/2 h-3.5 -translate-y-1/2 rounded-sm border border-dashed",
                                            running
                                              ? "border-brand/50"
                                              : "border-muted-foreground/40"
                                          )}
                                          style={{
                                            left: pct(row.start),
                                            width: span(
                                              row.start,
                                              row.expectedEnd
                                            ),
                                          }}
                                        />
                                      )}
                                    {/* work done */}
                                    {row.ranEnd !== undefined &&
                                      (job.manual ? (
                                        <span
                                          aria-hidden
                                          className={cn(
                                            "absolute top-1/2 h-3.5 -translate-y-1/2 rounded-sm border",
                                            job.status === "Waiting approval"
                                              ? "border-warning/60"
                                              : job.status === "Failed"
                                                ? "border-destructive/50"
                                                : "border-muted-foreground/30"
                                          )}
                                          style={{
                                            left: pct(row.start),
                                            width: span(row.start, row.ranEnd),
                                            ...hatch(
                                              job.status === "Waiting approval"
                                                ? "--warning"
                                                : job.status === "Failed"
                                                  ? "--destructive"
                                                  : "--muted-foreground"
                                            ),
                                          }}
                                        />
                                      ) : (
                                        <span
                                          aria-hidden
                                          className={cn(
                                            "absolute top-1/2 h-3.5 -translate-y-1/2 rounded-sm",
                                            softFailed
                                              ? toneFill.warning
                                              : toneFill[tone],
                                            running && "cicd-breathe",
                                            row.critical &&
                                              "ring-1 ring-foreground/70 ring-offset-1 ring-offset-card"
                                          )}
                                          style={{
                                            left: pct(row.start),
                                            width: span(row.start, row.ranEnd),
                                          }}
                                        />
                                      ))}
                                  </>
                                )}
                                {/* now */}
                                {model.nowSec !== undefined && (
                                  <span
                                    aria-hidden
                                    className="absolute -inset-y-1.5 w-px bg-brand"
                                    style={{ left: pct(model.nowSec) }}
                                  />
                                )}
                              </span>

                              <span
                                className={cn(
                                  "text-right font-mono text-2xs tabular-nums",
                                  running
                                    ? "text-brand"
                                    : "text-muted-foreground"
                                )}
                              >
                                {row.start === undefined
                                  ? "–"
                                  : row.estimated
                                    ? `~${formatSeconds(job.durationSec)}`
                                    : formatSeconds(
                                        (row.ranEnd ?? row.start) - row.start
                                      )}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent
                              side="top"
                              align="center"
                              className="max-w-72 text-left"
                            >
                              <span className="font-medium">{job.name}</span>
                              <span className="block opacity-80">
                                {rowSummary(row)}
                              </span>
                              {job.runnerId && (
                                <span className="block font-mono opacity-80">
                                  {job.runnerId}
                                </span>
                              )}
                              {row.critical && (
                                <span className="block opacity-80">
                                  On the critical path
                                </span>
                              )}
                            </TooltipContent>
                          </Tooltip>
                        </li>
                      )
                    })}
                </ol>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        <LegendSwatch label="Run time, coloured by status">
          <span className="h-2.5 w-full rounded-sm bg-success" />
        </LegendSwatch>
        {critical.length > 0 && (
          <LegendSwatch label="Critical path">
            <span className="h-2.5 w-full rounded-sm bg-success ring-1 ring-foreground/70 ring-offset-1 ring-offset-background" />
          </LegendSwatch>
        )}
        {anyQueue && (
          <LegendSwatch label="Waiting for a runner">
            <span className="h-1 w-full rounded-full bg-muted-foreground/35" />
          </LegendSwatch>
        )}
        {anyEstimate && (
          <LegendSwatch label="Expected">
            <span className="h-2.5 w-full rounded-sm border border-dashed border-muted-foreground/50" />
          </LegendSwatch>
        )}
        {anyGate && (
          <LegendSwatch
            label={
              model.hasCompression
                ? "Parked at a gate (axis compressed)"
                : "Parked at a gate"
            }
          >
            <span
              className="h-2.5 w-full rounded-sm border border-muted-foreground/30"
              style={hatch("--muted-foreground")}
            />
          </LegendSwatch>
        )}
        {model.nowSec !== undefined && (
          <LegendSwatch label="Now">
            <span className="mx-auto h-3 w-px bg-brand" />
          </LegendSwatch>
        )}
      </div>

      {critical.length > 1 && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">
            Critical path {formatSeconds(model.criticalSec)}
          </span>{" "}
          through {critical.map((r) => r.job.name).join(" → ")}. Shortening any
          other job does not make the run finish sooner.
        </p>
      )}
    </div>
  )
}
