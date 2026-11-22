import { cn } from "cn"

import type {
  CicdDeploymentStatus,
  JobStatus,
  PipelineRunStatus,
} from "@/lib/data/cicd"

import { cicdStatusTone, toneIcon, type CicdStatus } from "./tones"

/** The distinct shapes the kit draws. Several statuses can share one. */
export type StatusGlyph =
  | "success"
  | "failed"
  | "running"
  | "queued"
  | "pending"
  | "waiting"
  | "canceled"
  | "skipped"
  | "rolled-back"
  | "soft-failed"

const glyphFor: Record<CicdStatus, StatusGlyph> = {
  Queued: "queued",
  Pending: "pending",
  Running: "running",
  "In progress": "running",
  Succeeded: "success",
  Failed: "failed",
  Canceled: "canceled",
  "Waiting approval": "waiting",
  Skipped: "skipped",
  "Rolled back": "rolled-back",
}

/** Glyph for a status; exported so custom marks can reuse the mapping. */
export function statusGlyph(status: CicdStatus): StatusGlyph {
  return glyphFor[status] ?? "pending"
}

const knockout = {
  stroke: "var(--card)",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  fill: "none",
} as const

const outline = {
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  fill: "none",
} as const

function Glyph({ glyph }: { glyph: StatusGlyph }) {
  switch (glyph) {
    case "success":
      return (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path d="M4.9 8.3l2.1 2.1 4.1-4.4" {...knockout} />
        </>
      )
    case "failed":
      return (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path d="M5.7 5.7l4.6 4.6M10.3 5.7l-4.6 4.6" {...knockout} />
        </>
      )
    case "running":
      return (
        <>
          <circle cx="8" cy="8" r="6.25" {...outline} opacity={0.28} />
          <g
            className="motion-safe:animate-spin"
            style={{ transformOrigin: "8px 8px", animationDuration: "1.1s" }}
          >
            <path d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25" {...outline} />
          </g>
          <circle cx="8" cy="8" r="2" fill="currentColor" />
        </>
      )
    case "queued":
      return (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.25"
            {...outline}
            strokeDasharray="2.5 2.41"
          />
          <circle cx="8" cy="8" r="1.4" fill="currentColor" />
        </>
      )
    case "pending":
      return <circle cx="8" cy="8" r="6.25" {...outline} opacity={0.7} />
    case "waiting":
      return (
        <>
          <path
            d="M8 1.4 14.6 8 8 14.6 1.4 8Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          <path d="M6.7 6.2v3.6M9.3 6.2v3.6" {...knockout} strokeWidth={1.5} />
        </>
      )
    case "canceled":
      return (
        <>
          <circle cx="8" cy="8" r="6.25" {...outline} />
          <path d="M3.7 12.3l8.6-8.6" {...outline} />
        </>
      )
    case "skipped":
      return (
        <path
          d="M3.8 4.4 7.4 8l-3.6 3.6M8.6 4.4 12.2 8l-3.6 3.6"
          {...outline}
        />
      )
    case "rolled-back":
      return (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path
            d="M5.6 6.5h3.9a1.9 1.9 0 0 1 0 3.8H7.2M7.1 4.9 5.5 6.5l1.6 1.6"
            {...knockout}
            strokeWidth={1.4}
          />
        </>
      )
    case "soft-failed":
      return (
        <>
          <path
            d="M8 2.2 14.4 13.4H1.6Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          <path d="M8 6.4v3.1" {...knockout} strokeWidth={1.5} />
          <circle cx="8" cy="11.6" r="0.85" fill="var(--card)" />
        </>
      )
  }
}

export interface StatusIconProps {
  /** Any run, job, step or deployment status. */
  status: CicdStatus
  /**
   * Override the glyph, e.g. `"soft-failed"` for a failed job with
   * `allowFailure` (the run carried on).
   */
  glyph?: StatusGlyph
  /**
   * Take the colour from the parent (`currentColor`) instead of the status
   * tone. Use inside badges and buttons that already set a text colour.
   */
  inherit?: boolean
  /** Hide from assistive tech when the status is also written next to it. */
  decorative?: boolean
  /** Size and overrides; defaults to `size-4`. */
  className?: string
}

/**
 * One status mark for the whole module. Shape carries the meaning, colour
 * reinforces it: solid disc with check (succeeded), solid disc with cross
 * (failed), spinning arc (running / in progress), dashed ring (queued), thin
 * ring (pending), diamond with pause bars (waiting approval), ring with slash
 * (canceled), double chevron (skipped), disc with return arrow (rolled back).
 *
 * Server-safe. The spinner stops under `prefers-reduced-motion`.
 */
export function StatusIcon({
  status,
  glyph,
  inherit = false,
  decorative = false,
  className,
}: StatusIconProps) {
  const g = glyph ?? statusGlyph(status)
  const tone = g === "soft-failed" ? "warning" : cicdStatusTone(status)
  return (
    <svg
      viewBox="0 0 16 16"
      data-status={status}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : status}
      className={cn("size-4 shrink-0", !inherit && toneIcon[tone], className)}
    >
      <Glyph glyph={g} />
    </svg>
  )
}

/** `StatusIcon` typed for a pipeline run status. */
export function RunStatusIcon(
  props: Omit<StatusIconProps, "status"> & { status: PipelineRunStatus }
) {
  return <StatusIcon {...props} />
}

/** `StatusIcon` typed for a job, stage or step status. */
export function JobStatusIcon(
  props: Omit<StatusIconProps, "status"> & { status: JobStatus }
) {
  return <StatusIcon {...props} />
}

/** `StatusIcon` typed for a deployment status. */
export function DeploymentStatusIcon(
  props: Omit<StatusIconProps, "status"> & { status: CicdDeploymentStatus }
) {
  return <StatusIcon {...props} />
}
