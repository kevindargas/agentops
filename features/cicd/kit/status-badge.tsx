import {
  BugIcon,
  FlaskConicalIcon,
  HammerIcon,
  ServerCrashIcon,
  ShieldAlertIcon,
  ShuffleIcon,
  TimerOffIcon,
  type LucideIcon,
} from "lucide-react"

import {
  StateBadge,
  type BadgeSize,
  type Tone,
} from "@/components/shared/status-badge"
import type {
  CicdDeploymentStatus,
  DoraMetric,
  FailureCategory,
  JobStatus,
  PipelineRunStatus,
} from "@/lib/data/cicd"

import { StatusIcon } from "./status-icon"
import { cicdStatusTone, isLiveStatus, type CicdStatus } from "./tones"

export interface StatusBadgeProps {
  /** `sm` fits dense table rows; `default` for headers and cards. */
  size?: BadgeSize
  /** Replace the text, e.g. "Waiting · 1 of 2". The icon still shows `status`. */
  label?: string
  className?: string
}

/**
 * Status pill with the kit glyph instead of a dot, so the badge, the graph
 * node and the strip for one run all show the same shape and tone.
 */
export function CicdStatusBadge({
  status,
  size = "default",
  label,
  className,
}: StatusBadgeProps & { status: CicdStatus }) {
  return (
    <StateBadge
      state={label ?? status}
      tone={cicdStatusTone(status)}
      size={size}
      className={className}
      icon={
        <StatusIcon
          status={status}
          inherit
          decorative
          className={isLiveStatus(status) ? undefined : "opacity-90"}
        />
      }
    />
  )
}

/** Badge for a pipeline run status. Use in run tables, headers and cards. */
export function RunStatusBadge(
  props: StatusBadgeProps & { status: PipelineRunStatus }
) {
  return <CicdStatusBadge {...props} />
}

/** Badge for a job, stage or step status. */
export function JobStatusBadge(
  props: StatusBadgeProps & { status: JobStatus }
) {
  return <CicdStatusBadge {...props} />
}

/** Badge for a deployment status. */
export function DeploymentStatusBadge(
  props: StatusBadgeProps & { status: CicdDeploymentStatus }
) {
  return <CicdStatusBadge {...props} />
}

const failureMeta: Record<FailureCategory, { icon: LucideIcon; tone: Tone }> = {
  "Test failure": { icon: BugIcon, tone: "danger" },
  "Build error": { icon: HammerIcon, tone: "danger" },
  Infrastructure: { icon: ServerCrashIcon, tone: "warning" },
  Timeout: { icon: TimerOffIcon, tone: "warning" },
  "Flaky test": { icon: ShuffleIcon, tone: "warning" },
  "Policy gate": { icon: ShieldAlertIcon, tone: "info" },
  "Eval gate": { icon: FlaskConicalIcon, tone: "info" },
}

/**
 * Tone for a failure category: red for real defects (test, build), amber for
 * transient causes a retry usually clears (infrastructure, timeout, flaky),
 * blue for deliberate stops (policy and eval gates).
 */
export function failureCategoryTone(category: FailureCategory): Tone {
  return failureMeta[category].tone
}

/** Lucide icon for a failure category, for legends and list rows. */
export function failureCategoryIcon(category: FailureCategory): LucideIcon {
  return failureMeta[category].icon
}

/** Why a run failed, as a badge. `FailureCategory` is not in `stateTone`. */
export function FailureBadge({
  category,
  size = "default",
  className,
}: {
  category: FailureCategory
  size?: BadgeSize
  className?: string
}) {
  const { icon: Icon, tone } = failureMeta[category]
  return (
    <StateBadge
      state={category}
      tone={tone}
      size={size}
      className={className}
      icon={<Icon aria-hidden />}
    />
  )
}

const doraTone: Record<DoraMetric["tier"], Tone> = {
  Elite: "success",
  High: "info",
  Medium: "warning",
  Low: "danger",
}

/** Tone for a DORA tier ("High" and "Low" mean something else in `stateTone`). */
export function doraTierTone(tier: DoraMetric["tier"]): Tone {
  return doraTone[tier]
}

/** DORA performance tier badge: Elite, High, Medium, Low. */
export function DoraTierBadge({
  tier,
  size = "default",
  className,
}: {
  tier: DoraMetric["tier"]
  size?: BadgeSize
  className?: string
}) {
  return (
    <StateBadge
      state={tier}
      tone={doraTone[tier]}
      size={size}
      dot={false}
      className={className}
    />
  )
}
