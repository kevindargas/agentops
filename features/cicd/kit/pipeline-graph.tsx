"use client"

import * as React from "react"
import { cn } from "cn"
import { RecycleIcon } from "lucide-react"

import { toneClasses, type Tone } from "@/components/shared/status-badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  getCicdEnvironment,
  type JobStatus,
  type Pipeline,
  type PipelineRun,
} from "@/lib/data/cicd"

import { JobKindIcon, jobKindLabel } from "./chips"
import { formatSeconds } from "./format"
import {
  graphMetrics,
  layoutGraph,
  relatedJobs,
  stagesFromPipeline,
  stagesFromRun,
  type GraphJob,
  type GraphStage,
  type PlacedEdge,
} from "./graph-layout"
import { KitMotion } from "./motion"
import { StatusIcon } from "./status-icon"
import { jobStatusTone } from "./tones"

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

interface PipelineGraphBaseProps {
  /** Controlled selection. The selected node gets a ring and `aria-pressed`. */
  selectedJobId?: string | null
  /**
   * Called with the job id when a node is clicked or activated with Enter or
   * Space. Without it nodes are not interactive (hover still traces the path).
   * Ids are RUN job ids for a run (`test-3-12`), definition ids for a pipeline.
   */
  onSelectJob?: (jobId: string) => void
  /**
   * `full` (default): two-line nodes with duration, for record pages.
   * `compact`: one-line nodes, for sheets, cards and side panels.
   */
  variant?: "full" | "compact"
  /**
   * Extra tooltip line per job, e.g. `(id) => jobBlockedReason(run, job)` to
   * explain why a deploy job is still queued.
   */
  jobNote?: (jobId: string) => string | undefined
  /** Accessible name of the graph. Defaults to "Pipeline graph". */
  ariaLabel?: string
  className?: string
}

export type PipelineGraphProps = PipelineGraphBaseProps &
  (
    | {
        /** Draw a pipeline DEFINITION: no statuses, typical durations. */
        pipeline: Pipeline
        run?: undefined
        stages?: undefined
      }
    | {
        /** Draw a RUN: statuses, durations, live progress. */
        run: PipelineRun
        pipeline?: undefined
        stages?: undefined
      }
    | {
        /** Escape hatch: pre-built stages (see `stagesFromRun`). */
        stages: GraphStage[]
        pipeline?: undefined
        run?: undefined
      }
  )

/* -------------------------------------------------------------------------- */
/* Node look                                                                   */
/* -------------------------------------------------------------------------- */

const nodeTone: Record<Tone, string> = {
  success: "border-success/35 bg-card",
  danger: "border-destructive/45 bg-destructive/[0.07]",
  progress: "border-brand/50 bg-brand/[0.07]",
  brand: "border-brand/50 bg-brand/[0.07]",
  warning: "border-warning/70 bg-warning/[0.12]",
  info: "border-info/35 bg-card",
  neutral: "border-border bg-card",
  muted: "border-border bg-card",
}

/** Effective tone: a failed job that may fail is a warning, not an error. */
function toneOf(job: GraphJob): Tone {
  if (!job.status) return "neutral"
  if (job.status === "Failed" && job.allowFailure) return "warning"
  return jobStatusTone(job.status)
}

function subtitle(job: GraphJob): string {
  const d = formatSeconds(job.durationSec)
  if (!job.status) {
    if (job.manual) return "Manual approval"
    return `${job.runnerLabel ?? jobKindLabel(job.kind)} · ~${d}`
  }
  if (job.manual) {
    const a = job.approvals
    switch (job.status) {
      case "Waiting approval":
        return a ? `${a.given} of ${a.required} approvals` : "Awaiting approval"
      case "Succeeded":
        return "Approved"
      case "Failed":
        return "Rejected"
      default:
        return job.status === "Pending" ? "Manual approval" : job.status
    }
  }
  switch (job.status) {
    case "Succeeded":
      return job.reused ? `Reused · ${d}` : d
    case "Failed":
      return job.allowFailure ? `Failed, allowed · ${d}` : `Failed · ${d}`
    case "Running":
      return `${formatSeconds(job.elapsedSec ?? 0)} of ~${d}`
    case "Canceled":
      return job.elapsedSec
        ? `Canceled · ${formatSeconds(job.elapsedSec)}`
        : "Canceled"
    default:
      return job.status
  }
}

function describe(job: GraphJob) {
  return [
    job.name,
    job.matrixValue,
    job.status ?? jobKindLabel(job.kind),
    job.status && !job.manual ? subtitle(job) : undefined,
  ]
    .filter(Boolean)
    .join(", ")
}

/** Connector classes from the two jobs it joins. */
function edgeClass(from: GraphJob | undefined, to: GraphJob | undefined) {
  const s = from?.status
  const t = to?.status
  if (!s || !t) return "stroke-muted-foreground/35"
  if (s === "Failed" && !from?.allowFailure)
    return "stroke-destructive/50 [stroke-dasharray:2_4]"
  const passed = s === "Succeeded" || (s === "Failed" && from?.allowFailure)
  if (passed && t === "Running") return "stroke-brand/80 cicd-flow"
  if (passed && t === "Waiting approval") return "stroke-warning"
  if (passed && t !== "Pending" && t !== "Skipped" && t !== "Canceled")
    return "stroke-success/60"
  return "stroke-muted-foreground/30"
}

const STARTED: JobStatus[] = ["Running", "Failed", "Waiting approval", "Queued"]

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The pipeline as a left-to-right graph: one panel per stage, job nodes inside
 * it, a connector for every `needs` edge.
 *
 * - Works for a DEFINITION (`pipeline=`) and for a RUN (`run=`). A run node is
 *   tinted by status, shows the status glyph and its duration; a running node
 *   shows elapsed of expected and a progress hairline; connectors into it flow.
 * - Manual gates are pill-shaped. Skipped jobs are dashed and dimmed. Jobs with
 *   `allowFailure` carry a "may fail" tag and turn amber, not red, on failure.
 *   Matrix jobs stack on a definition and expand to one node each on a run.
 * - Hover or focus traces the upstream and downstream path and dims the rest.
 * - Keyboard: Tab enters the graph, arrow keys move between jobs, Home/End
 *   jump to the first/last job, Enter or Space selects.
 * - Wider than its container it scrolls horizontally inside itself with edge
 *   fades, and brings the selected (or first active) job into view.
 *
 * Pure presentation: pass the run from `runStore` and it re-renders per tick.
 */
export function PipelineGraph(props: PipelineGraphProps) {
  const {
    selectedJobId,
    onSelectJob,
    variant = "full",
    jobNote,
    ariaLabel = "Pipeline graph",
    className,
  } = props
  const { pipeline, run, stages: given } = props
  const compact = variant === "compact"
  const m = graphMetrics[variant]

  const stages = React.useMemo(
    () =>
      given ??
      (run ? stagesFromRun(run) : pipeline ? stagesFromPipeline(pipeline) : []),
    [given, run, pipeline]
  )
  // Layout depends on structure only, so a tick that changes statuses and
  // durations does not re-route the graph.
  const shape = stages
    .map(
      (s) =>
        `${s.id}:${s.jobs.map((j) => `${j.id}<${j.needs.join(",")}`).join(";")}`
    )
    .join("|")
  const layout = React.useMemo(
    () => layoutGraph(stages, m),
    // `shape` stands in for `stages`: positions never read status or timing.
    // Live job and stage objects are looked up by id at render time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shape, m]
  )
  const stageById = new Map(stages.map((s) => [s.id, s]))
  const jobs = React.useMemo(
    () => new Map(stages.flatMap((s) => s.jobs.map((j) => [j.id, j]))),
    [stages]
  )

  const [active, setActive] = React.useState<string | null>(null)
  const related = React.useMemo(
    () => (active ? relatedJobs(layout.edges, active) : null),
    [active, layout.edges]
  )

  // Roving tabindex: the selected job, else the first one.
  const firstId = layout.columns[0]?.[0]
  const [focusId, setFocusId] = React.useState<string | null>(null)
  const tabbable =
    (focusId && jobs.has(focusId) && focusId) ||
    (selectedJobId && jobs.has(selectedJobId) && selectedJobId) ||
    firstId

  const nodeRefs = React.useRef(new Map<string, HTMLElement>())
  const scroller = React.useRef<HTMLDivElement>(null)
  const [fade, setFade] = React.useState({ left: false, right: false })

  const measure = React.useCallback(() => {
    const el = scroller.current
    if (!el) return
    const left = el.scrollLeft > 4
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
    setFade((f) => (f.left === left && f.right === right ? f : { left, right }))
  }, [])

  React.useEffect(() => {
    const el = scroller.current
    if (!el || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure, layout.width])

  // Bring the selected job (or, on first paint, the first job that needs
  // attention) into view without moving the page.
  const attentionId = stages
    .flatMap((s) => s.jobs)
    .find((j) => j.status && STARTED.includes(j.status))?.id
  const targetId = selectedJobId ?? attentionId
  React.useEffect(() => {
    const el = scroller.current
    const node = layout.nodes.find((n) => n.job.id === targetId)
    if (!el || !node || el.scrollWidth <= el.clientWidth) return
    const pad = 32
    const left = node.x - pad
    const right = node.x + m.nodeW + pad
    if (left < el.scrollLeft) el.scrollLeft = Math.max(0, left)
    else if (right > el.scrollLeft + el.clientWidth)
      el.scrollLeft = right - el.clientWidth
  }, [targetId, layout.nodes, m.nodeW])

  function move(from: string, key: string) {
    const node = layout.nodes.find((n) => n.job.id === from)
    if (!node) return undefined
    const cols = layout.columns
    const inCol = cols[node.col]
    const index = inCol.indexOf(from)
    const nearest = (col: number) => {
      const ids = cols[col]
      if (!ids?.length) return undefined
      return ids.reduce((best, id) => {
        const row = (i: string) =>
          layout.nodes.find((n) => n.job.id === i)?.row ?? 0
        return Math.abs(row(id) - node.row) < Math.abs(row(best) - node.row)
          ? id
          : best
      })
    }
    switch (key) {
      case "ArrowRight":
        return nearest(node.col + 1)
      case "ArrowLeft":
        return nearest(node.col - 1)
      case "ArrowDown":
        return inCol[index + 1]
      case "ArrowUp":
        return inCol[index - 1]
      case "Home":
        return cols[0]?.[0]
      case "End":
        return cols[cols.length - 1]?.at(-1)
      default:
        return undefined
    }
  }

  function onKeyDown(event: React.KeyboardEvent, id: string) {
    const next = move(id, event.key)
    if (!next) return
    event.preventDefault()
    setFocusId(next)
    nodeRefs.current.get(next)?.focus()
  }

  if (!layout.nodes.length) {
    return (
      <p className={cn("text-sm text-muted-foreground", className)}>
        This pipeline has no jobs.
      </p>
    )
  }

  const mask =
    fade.left || fade.right
      ? `linear-gradient(to right, ${fade.left ? "transparent, black 28px" : "black, black"}, ${fade.right ? "black calc(100% - 28px), transparent" : "black, black"})`
      : undefined

  return (
    <div
      ref={scroller}
      onScroll={measure}
      data-slot="pipeline-graph"
      data-variant={variant}
      className={cn(
        "max-w-full [scrollbar-width:thin] overflow-x-auto overscroll-x-contain",
        className
      )}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    >
      <KitMotion />
      <div
        role="group"
        aria-label={ariaLabel}
        className="relative"
        style={{ width: layout.width, height: layout.height }}
      >
        {/* Stage panels */}
        {layout.stages.map(({ stage: placed, x, width }) => {
          const stage = stageById.get(placed.id) ?? placed
          const passed = stage.jobs.filter(
            (j) => j.status === "Succeeded"
          ).length
          const count = !stage.status
            ? stage.jobs.length === 1
              ? "1 job"
              : `${stage.jobs.length} jobs`
            : stage.status === "Skipped"
              ? ""
              : `${passed}/${stage.jobs.length}`
          return (
            <section
              key={stage.id}
              aria-label={`Stage ${stage.name}${stage.status ? `, ${stage.status}` : ""}`}
              className="absolute inset-y-0 rounded-xl bg-muted/50 dark:bg-muted/30"
              style={{ left: x, width }}
            >
              <header
                className="flex items-center gap-1.5"
                style={{
                  height: m.headerH,
                  paddingInline: m.stagePadX + 2,
                }}
              >
                {stage.status && (
                  <StatusIcon
                    status={stage.status}
                    decorative
                    className="size-3"
                  />
                )}
                <span className="min-w-0 truncate eyebrow">{stage.name}</span>
                <span className="ml-auto shrink-0 text-2xs text-muted-foreground/80 tabular-nums">
                  {count}
                </span>
              </header>
            </section>
          )
        })}

        {/* Connectors */}
        <svg
          aria-hidden
          width={layout.width}
          height={layout.height}
          className="pointer-events-none absolute inset-0"
          fill="none"
        >
          {orderEdges(layout.edges, related).map((e) => {
            const on = related ? related.has(e.from) && related.has(e.to) : null
            return (
              <path
                key={e.id}
                d={e.d}
                strokeWidth={on ? 2 : 1.5}
                strokeLinecap="round"
                className={cn(
                  "transition-[opacity,stroke] duration-150",
                  on
                    ? "stroke-foreground/70"
                    : edgeClass(jobs.get(e.from), jobs.get(e.to)),
                  on === false && "opacity-25"
                )}
              />
            )
          })}
        </svg>

        {/* Jobs */}
        {layout.nodes.map(({ job: placed, x, y }) => {
          const job = jobs.get(placed.id) ?? placed
          const tone = toneOf(job)
          const selected = selectedJobId === job.id
          const dim = related ? !related.has(job.id) : false
          const skipped = job.status === "Skipped"
          const quiet =
            job.status === "Pending" ||
            job.status === "Queued" ||
            job.status === "Canceled" ||
            skipped
          const running = job.status === "Running"
          const pct = running
            ? Math.min(
                100,
                ((job.elapsedSec ?? 0) / Math.max(1, job.durationSec)) * 100
              )
            : 0
          const matrix = job.matrixValues?.length ?? 0
          const env = job.environmentId
            ? getCicdEnvironment(job.environmentId)
            : undefined
          const note = jobNote?.(job.id)
          const suffix = job.matrixValue ? ` (${job.matrixValue})` : ""
          const name =
            suffix && job.name.endsWith(suffix)
              ? job.name.slice(0, -suffix.length)
              : job.name
          const softFailed = job.status === "Failed" && job.allowFailure

          const body = (
            <>
              <span
                className={cn(
                  "flex shrink-0 items-center justify-center",
                  compact ? "size-4" : "size-5"
                )}
              >
                {job.status ? (
                  <StatusIcon
                    status={job.status}
                    glyph={softFailed ? "soft-failed" : undefined}
                    decorative
                    className={compact ? "size-3.5" : "size-4"}
                  />
                ) : job.manual ? (
                  <StatusIcon
                    status="Waiting approval"
                    inherit
                    decorative
                    className={cn(
                      "text-muted-foreground/70",
                      compact ? "size-3.5" : "size-4"
                    )}
                  />
                ) : (
                  <JobKindIcon
                    kind={job.kind}
                    className={compact ? "size-3.5" : "size-4"}
                  />
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col text-left">
                <span
                  className={cn(
                    "truncate font-medium",
                    compact ? "text-xs" : "text-[0.8125rem] leading-4.5",
                    quiet && "text-muted-foreground"
                  )}
                >
                  {name}
                </span>
                {!compact && (
                  <span
                    className={cn(
                      "truncate text-2xs leading-3.5 tabular-nums",
                      tone === "danger" ||
                        tone === "warning" ||
                        tone === "progress"
                        ? toneClasses[tone].text
                        : "text-muted-foreground"
                    )}
                  >
                    {subtitle(job)}
                  </span>
                )}
              </span>
              {job.reused && (
                <RecycleIcon
                  aria-label="Reused from the previous attempt"
                  className="size-3 shrink-0 text-muted-foreground"
                />
              )}
              {(job.matrixValue || matrix > 1) && (
                <span className="max-w-[6.5rem] shrink-0 truncate rounded-sm bg-muted px-1 font-mono text-3xs leading-4 text-muted-foreground tabular-nums">
                  {job.matrixValue ?? `×${matrix}`}
                </span>
              )}
              {job.allowFailure && !compact && !job.matrixValue && (
                <span className="shrink-0 rounded-sm border border-dashed px-1 text-3xs leading-3.5 text-muted-foreground">
                  may fail
                </span>
              )}
              {running && (
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-brand/15"
                >
                  <span
                    className="block h-full rounded-r-full bg-brand transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
                    style={{ width: `${pct}%` }}
                  />
                </span>
              )}
            </>
          )

          const shell = cn(
            "absolute flex items-center overflow-hidden border text-left shadow-xs transition-[opacity,box-shadow,border-color,background-color] duration-150 outline-none",
            compact ? "gap-1.5 px-2" : "gap-2 px-2.5",
            job.manual ? "rounded-full" : "rounded-lg",
            job.manual && (compact ? "pr-3" : "pr-3.5"),
            nodeTone[tone],
            skipped && "border-dashed bg-transparent shadow-none",
            job.allowFailure && !job.status && "border-dashed",
            matrix > 1 &&
              "shadow-[3px_3px_0_-1px_var(--card),3px_3px_0_0_var(--border)]",
            selected && "border-brand ring-2 ring-brand/35",
            dim && "opacity-40",
            onSelectJob &&
              "cursor-pointer hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring",
            selected && onSelectJob && "hover:border-brand"
          )
          const style = { left: x, top: y, width: m.nodeW, height: m.nodeH }
          const hover = {
            onMouseEnter: () => setActive(job.id),
            onMouseLeave: () => setActive(null),
            onFocus: () => {
              setActive(job.id)
              setFocusId(job.id)
            },
            onBlur: () => setActive(null),
          }
          const ref = (el: HTMLElement | null) => {
            if (el) nodeRefs.current.set(job.id, el)
            else nodeRefs.current.delete(job.id)
          }

          return (
            <Tooltip key={job.id}>
              <TooltipTrigger
                render={
                  onSelectJob ? (
                    <button
                      ref={ref}
                      type="button"
                      data-job={job.id}
                      data-status={job.status}
                      aria-pressed={selected}
                      aria-label={describe(job)}
                      tabIndex={tabbable === job.id ? 0 : -1}
                      onClick={() => onSelectJob(job.id)}
                      onKeyDown={(e) => onKeyDown(e, job.id)}
                      className={shell}
                      style={style}
                      {...hover}
                    />
                  ) : (
                    <div
                      ref={ref}
                      data-job={job.id}
                      data-status={job.status}
                      role="img"
                      aria-label={describe(job)}
                      className={shell}
                      style={style}
                      onMouseEnter={hover.onMouseEnter}
                      onMouseLeave={hover.onMouseLeave}
                    />
                  )
                }
              >
                {body}
              </TooltipTrigger>
              <TooltipContent
                side="top"
                className="flex-col items-start gap-0.5 text-left"
              >
                <span className="font-medium">
                  {name}
                  {suffix}
                </span>
                <span className="opacity-80">
                  {job.manual ? "Manual approval gate" : jobKindLabel(job.kind)}
                  {job.status
                    ? ` · ${subtitle(job)}`
                    : ` · ~${formatSeconds(job.durationSec)}`}
                </span>
                {matrix > 1 && (
                  <span className="opacity-80">
                    Matrix: {job.matrixValues?.join(", ")}
                  </span>
                )}
                {env && (
                  <span className="opacity-80">Deploys to {env.name}</span>
                )}
                {job.runnerLabel && !job.manual && (
                  <span className="font-mono text-2xs opacity-70">
                    runs-on: {job.runnerLabel}
                  </span>
                )}
                {job.allowFailure && (
                  <span className="opacity-80">
                    Allowed to fail: the run continues
                  </span>
                )}
                {job.reused && (
                  <span className="opacity-80">
                    Result reused from the previous attempt
                  </span>
                )}
                {job.needs.length > 0 && (
                  <span className="opacity-70">
                    Needs{" "}
                    {job.needs
                      .map((n) => {
                        const need = jobs.get(n)
                        if (!need) return n
                        return need.matrixValue
                          ? `${need.name} (${need.matrixValue})`
                          : need.name
                      })
                      .join(", ")}
                  </span>
                )}
                {note && <span className="font-medium">{note}</span>}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}

/** Draw traced connectors last so they sit on top of the dimmed ones. */
function orderEdges(edges: PlacedEdge[], related: Set<string> | null) {
  if (!related) return edges
  const on = (e: PlacedEdge) => related.has(e.from) && related.has(e.to)
  return [...edges].sort((a, b) => Number(on(a)) - Number(on(b)))
}
