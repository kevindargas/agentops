import { cn } from "cn"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { JobStatus } from "@/lib/data/cicd"

import { KitMotion } from "./motion"
import { StatusIcon } from "./status-icon"

/** Structural subset of `RunStage`, so `run.stages` can be passed as is. */
export interface StageSummary {
  id: string
  name: string
  status: JobStatus
  jobs?: { status: JobStatus }[]
}

function stageDetail(stage: StageSummary) {
  const jobs = stage.jobs ?? []
  if (!jobs.length) return stage.status
  const done = jobs.filter(
    (j) => j.status === "Succeeded" || j.status === "Skipped"
  ).length
  const failed = jobs.filter((j) => j.status === "Failed").length
  return `${stage.status} · ${done} of ${jobs.length} jobs done${failed ? `, ${failed} failed` : ""}`
}

function StageTip({ stage }: { stage: StageSummary }) {
  return (
    <TooltipContent className="flex-col items-start gap-0 text-left">
      <span className="font-medium">{stage.name}</span>
      <span className="opacity-80">{stageDetail(stage)}</span>
    </TooltipContent>
  )
}

function summary(stages: StageSummary[]) {
  return `${stages.length} stages: ${stages.map((s) => `${s.name} ${s.status}`).join(", ")}`
}

export interface StageDotsProps {
  /** `run.stages`, in pipeline order. */
  stages: StageSummary[]
  /** `sm` (14px glyphs) for table rows, `md` (16px) for cards and headers. */
  size?: "sm" | "md"
  className?: string
}

/**
 * One status glyph per stage joined by hairlines: the run's progress on one
 * line, readable without colour. Each glyph has a tooltip with the stage name
 * and job counts. Use in run tables, lists and record headers.
 */
export function StageDots({ stages, size = "sm", className }: StageDotsProps) {
  return (
    <span
      role="group"
      aria-label={summary(stages)}
      className={cn("inline-flex shrink-0 items-center", className)}
    >
      {stages.map((stage, i) => (
        <span key={stage.id} className="inline-flex items-center">
          {i > 0 && (
            <span
              aria-hidden
              className={cn(
                "h-px bg-muted-foreground/35",
                size === "sm" ? "w-1.5" : "w-2.5"
              )}
            />
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={`${stage.name}: ${stageDetail(stage)}`}
                  className="inline-flex cursor-default rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                />
              }
            >
              <StatusIcon
                status={stage.status}
                decorative
                className={size === "sm" ? "size-3.5" : "size-4"}
              />
            </TooltipTrigger>
            <StageTip stage={stage} />
          </Tooltip>
        </span>
      ))}
    </span>
  )
}

const segmentFill: Record<JobStatus, string> = {
  Succeeded: "bg-success",
  Failed: "bg-destructive",
  Running: "bg-brand",
  "Waiting approval": "bg-warning",
  Queued: "bg-muted-foreground/45",
  Canceled: "bg-muted-foreground/35",
  Pending: "bg-muted-foreground/20",
  Skipped: "bg-muted-foreground/20",
}

export interface PipelineMiniGraphProps {
  /** `run.stages`, in pipeline order. */
  stages: StageSummary[]
  /** Width and overrides; defaults to `w-28`. Segments share it equally. */
  className?: string
}

/**
 * Segmented progress bar: one segment per stage, filled by the stage's status
 * (failed beats waiting beats running), the running segment shimmers. Denser
 * than `StageDots`; use it where rows are tight or stages are many, and keep a
 * status badge or icon in the same row because the bar is colour-led.
 */
export function PipelineMiniGraph({
  stages,
  className,
}: PipelineMiniGraphProps) {
  return (
    <span
      role="group"
      aria-label={summary(stages)}
      className={cn(
        "inline-flex w-28 shrink-0 items-center gap-0.5",
        className
      )}
    >
      <KitMotion />
      {stages.map((stage) => (
        <Tooltip key={stage.id}>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={`${stage.name}: ${stageDetail(stage)}`}
                className="group/seg inline-flex h-4 min-w-1.5 flex-1 cursor-default items-center outline-none"
              />
            }
          >
            <span
              className={cn(
                "relative block h-1.5 w-full overflow-hidden rounded-full transition-[height] group-hover/seg:h-2 group-focus-visible/seg:h-2 group-focus-visible/seg:ring-2 group-focus-visible/seg:ring-ring/60",
                segmentFill[stage.status]
              )}
            >
              {stage.status === "Running" && (
                <span aria-hidden className="cicd-sheen absolute inset-0" />
              )}
            </span>
          </TooltipTrigger>
          <StageTip stage={stage} />
        </Tooltip>
      ))}
    </span>
  )
}
