import { toneForState, type Tone } from "@/components/shared/status-badge"
import type {
  CicdDeploymentStatus,
  JobStatus,
  PipelineRunStatus,
} from "@/lib/data/cicd"

/**
 * Every status the CI/CD kit can draw: run, job, stage, step and deployment
 * vocabularies share one set of glyphs and tones.
 */
export type CicdStatus = PipelineRunStatus | JobStatus | CicdDeploymentStatus

/**
 * Tone for a run status. Delegates to `stateTone` in
 * `components/shared/status-badge.tsx`, so `<StateBadge state="Failed" />`,
 * `RunStatusIcon`, graph nodes and history strips always agree.
 */
export function runStatusTone(status: PipelineRunStatus): Tone {
  return toneForState(status)
}

/** Tone for a job, stage or step status (adds `Pending`). */
export function jobStatusTone(status: JobStatus): Tone {
  return toneForState(status)
}

/** Tone for a deployment status. */
export function deploymentStatusTone(status: CicdDeploymentStatus): Tone {
  return toneForState(status)
}

/** Tone for any CI/CD status string; the three typed helpers call this. */
export function cicdStatusTone(status: CicdStatus): Tone {
  return toneForState(status)
}

/** True for statuses that are actively changing (drives pulses and spinners). */
export function isLiveStatus(status: CicdStatus): boolean {
  return status === "Running" || status === "In progress"
}

/**
 * Attention order, worst first. A stage or a group of jobs is summarised by
 * the first status in this list that any member has.
 */
const SEVERITY: JobStatus[] = [
  "Failed",
  "Waiting approval",
  "Running",
  "Queued",
  "Canceled",
  "Pending",
  "Succeeded",
  "Skipped",
]

/**
 * The status that best summarises a group (a stage, a matrix): failed beats
 * waiting beats running beats queued; `Succeeded` only when nothing else is
 * left. Returns `Pending` for an empty list.
 */
export function worstJobStatus(statuses: JobStatus[]): JobStatus {
  if (!statuses.length) return "Pending"
  for (const s of SEVERITY) if (statuses.includes(s)) return s
  return statuses[0]
}

/**
 * Solid fill per tone for bars, segments and strip cells. Solid `bg-*` tokens,
 * never the `*-text` ones, so marks keep their weight in dark mode.
 */
export const toneFill: Record<Tone, string> = {
  success: "bg-success",
  danger: "bg-destructive",
  progress: "bg-brand",
  brand: "bg-brand",
  warning: "bg-warning",
  info: "bg-info",
  neutral: "bg-foreground/45",
  muted: "bg-muted-foreground/35",
}

/** Icon colour per tone: vivid on a surface, readable in both modes. */
export const toneIcon: Record<Tone, string> = {
  success: "text-success",
  danger: "text-destructive",
  progress: "text-brand",
  brand: "text-brand",
  warning: "text-warning-text",
  info: "text-info",
  neutral: "text-foreground/70",
  muted: "text-muted-foreground",
}

/** SVG stroke per tone, for connectors and rings. */
export const toneStroke: Record<Tone, string> = {
  success: "stroke-success",
  danger: "stroke-destructive",
  progress: "stroke-brand",
  brand: "stroke-brand",
  warning: "stroke-warning",
  info: "stroke-info",
  neutral: "stroke-foreground/45",
  muted: "stroke-muted-foreground/40",
}
