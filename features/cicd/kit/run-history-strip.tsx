import Link from "next/link"
import { cn } from "cn"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  runActiveSec,
  type PipelineRun,
  type PipelineRunStatus,
} from "@/lib/data/cicd"

import { formatSeconds } from "./format"
import { KitMotion } from "./motion"

const barFill: Record<PipelineRunStatus, string> = {
  Succeeded: "bg-success",
  Failed: "bg-destructive",
  Running: "bg-brand",
  "Waiting approval": "bg-warning",
  Queued: "bg-muted-foreground/45",
  Canceled: "bg-muted-foreground/35",
  Skipped: "bg-muted-foreground/25",
}

/** Nearest-rank percentile of a list of numbers. */
function percentile(values: number[], p: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
}

export interface RunHistoryStripProps {
  /** Runs of ONE pipeline, in any order; the newest `count` are drawn. */
  runs: PipelineRun[]
  /** Slots in the strip. Missing runs render as baseline ticks. Default 20. */
  count?: number
  /**
   * Seconds that map to full height. Defaults to the p95 of the drawn runs;
   * pass `pipelineStats(p, runs).p95DurationSec` to share a scale across rows.
   */
  scaleSec?: number
  /** Link target per run. Defaults to `/cicd/runs/<id>`. */
  href?: (run: PipelineRun) => string
  /** Stretch bars to fill the width instead of the fixed 6px bars. */
  fluid?: boolean
  /** Height and overrides; defaults to `h-7`. */
  className?: string
}

/**
 * The last N runs of a pipeline as slim bars, oldest on the left: height is
 * the active duration relative to p95, colour is the status. Each bar is a
 * link to its run with a tooltip (number, branch, status, duration). With
 * fewer than N runs the strip pads with baseline ticks on the left so rows in
 * a table stay aligned to "now" on the right.
 */
export function RunHistoryStrip({
  runs,
  count = 20,
  scaleSec,
  href = (run) => `/cicd/runs/${run.id}`,
  fluid = false,
  className,
}: RunHistoryStripProps) {
  const drawn = [...runs]
    .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt))
    .slice(-count)
  const durations = drawn.map(runActiveSec)
  const scale = Math.max(1, scaleSec ?? percentile(durations, 0.95))
  const missing = Math.max(0, count - drawn.length)
  const failed = drawn.filter((r) => r.status === "Failed").length
  const slot = fluid ? "min-w-1 flex-1" : "w-1.5"

  return (
    <span
      role="group"
      aria-label={
        drawn.length
          ? `Last ${drawn.length} runs, ${failed} failed`
          : "No runs yet"
      }
      className={cn(
        "inline-flex h-7 shrink-0 items-end gap-0.5",
        fluid && "flex w-full",
        className
      )}
    >
      <KitMotion />
      {Array.from({ length: missing }, (_, i) => (
        <span
          key={`empty-${i}`}
          aria-hidden
          className={cn("h-0.5 rounded-full bg-muted-foreground/20", slot)}
        />
      ))}
      {drawn.map((run, i) => {
        const sec = durations[i]
        const pct = Math.min(100, Math.max(14, (sec / scale) * 100))
        const live = run.status === "Running" || run.status === "Queued"
        return (
          <Tooltip key={run.id}>
            <TooltipTrigger
              render={
                <Link
                  href={href(run)}
                  aria-label={`Run #${run.number}, ${run.status}, ${formatSeconds(sec)}`}
                  className={cn(
                    "group/bar flex h-full items-end rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
                    slot
                  )}
                />
              }
            >
              <span
                className={cn(
                  "block w-full rounded-[2px] transition-[filter,opacity] group-hover/bar:brightness-110 group-hover/bar:saturate-150",
                  barFill[run.status],
                  live && "cicd-breathe"
                )}
                style={{ height: `${pct}%` }}
              />
            </TooltipTrigger>
            <TooltipContent className="flex-col items-start gap-0 text-left">
              <span className="font-medium tabular-nums">
                #{run.number}
                {run.attempt > 1 ? ` · attempt ${run.attempt}` : ""} ·{" "}
                {run.status}
              </span>
              <span className="tabular-nums opacity-80">
                <span className="font-mono text-2xs">{run.branch}</span> ·{" "}
                {formatSeconds(sec)}
                {run.failure ? ` · ${run.failure.category}` : ""}
              </span>
            </TooltipContent>
          </Tooltip>
        )
      })}
    </span>
  )
}
