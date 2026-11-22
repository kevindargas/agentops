import { cn } from "cn"
import {
  ActivityIcon,
  BadgeCheckIcon,
  BellIcon,
  CableIcon,
  CalendarClockIcon,
  CloudUploadIcon,
  FileDiffIcon,
  FlaskConicalIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  GitPullRequestIcon,
  HammerIcon,
  InfinityIcon,
  ListChecksIcon,
  LockIcon,
  MousePointerClickIcon,
  PackageIcon,
  RocketIcon,
  ShieldCheckIcon,
  SnowflakeIcon,
  TagIcon,
  TestTubeDiagonalIcon,
  UserCheckIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react"

import {
  StatusDot,
  toneClasses,
  toneForState,
  type Tone,
} from "@/components/shared/status-badge"
import { Badge } from "@/components/ui/badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type {
  EnvironmentTier,
  JobKind,
  PipelineKind,
  RunTriggerKind,
} from "@/lib/data/cicd"

/* -------------------------------------------------------------------------- */
/* Shared chip shell                                                           */
/* -------------------------------------------------------------------------- */

/**
 * The quiet inline chip every ref in the module uses: muted fill, mono text,
 * 11px. Exported so page-level one-offs (a runner label, a cache key) match.
 */
export const chipClass =
  "inline-flex h-5 max-w-full min-w-0 items-center gap-1 rounded-md bg-muted px-1.5 font-mono text-2xs leading-none text-foreground/85 [&>svg]:size-3 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"

/* -------------------------------------------------------------------------- */
/* Branch                                                                      */
/* -------------------------------------------------------------------------- */

export interface BranchChipProps {
  /** Branch name, or the tag name when `tag` is set. */
  branch: string
  /** Pull request number: switches the icon and appends `#N`. */
  pullRequest?: number
  /** Render as a tag ref (tag icon). */
  tag?: boolean
  /** Width cap; the name truncates and the full ref is in `title`. */
  className?: string
}

/**
 * Git ref in mono with a branch, pull-request or tag icon. Truncates at
 * `max-w-44` by default; pass `className="max-w-none"` where there is room.
 */
export function BranchChip({
  branch,
  pullRequest,
  tag = false,
  className,
}: BranchChipProps) {
  const Icon = tag
    ? TagIcon
    : pullRequest !== undefined
      ? GitPullRequestIcon
      : GitBranchIcon
  return (
    <span
      className={cn(chipClass, "max-w-44", className)}
      title={pullRequest !== undefined ? `${branch} · #${pullRequest}` : branch}
    >
      <Icon aria-hidden />
      <span className="truncate">{branch}</span>
      {pullRequest !== undefined && (
        <span className="shrink-0 text-muted-foreground tabular-nums">
          #{pullRequest}
        </span>
      )}
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/* Trigger                                                                     */
/* -------------------------------------------------------------------------- */

const triggerMeta: Record<RunTriggerKind, { icon: LucideIcon; label: string }> =
  {
    push: { icon: GitCommitHorizontalIcon, label: "Push" },
    pull_request: { icon: GitPullRequestIcon, label: "Pull request" },
    tag: { icon: TagIcon, label: "Tag" },
    schedule: { icon: CalendarClockIcon, label: "Schedule" },
    manual: { icon: MousePointerClickIcon, label: "Manual" },
    upstream: { icon: WorkflowIcon, label: "Upstream" },
  }

/** Short label for a trigger kind: "Push", "Pull request", "Schedule"... */
export function triggerLabel(kind: RunTriggerKind) {
  return triggerMeta[kind].label
}

/** Lucide icon for a trigger kind. */
export function triggerIcon(kind: RunTriggerKind): LucideIcon {
  return triggerMeta[kind].icon
}

export interface TriggerChipProps {
  /** `run.trigger.kind` or `pipeline.triggers[n].kind`. */
  kind: RunTriggerKind
  /** Replace the default label, e.g. a cron string or `describeTrigger(t)`. */
  label?: string
  /** Extra line for the tooltip, e.g. "Every day at 02:00 UTC". */
  detail?: string
  /**
   * `chip` (default) is icon + label on a muted fill, `plain` is icon + label
   * as inline text for table cells, `icon` is the icon alone with a tooltip.
   */
  variant?: "chip" | "plain" | "icon"
  className?: string
}

/** What started a run: push, pull request, tag, schedule, manual, upstream. */
export function TriggerChip({
  kind,
  label,
  detail,
  variant = "chip",
  className,
}: TriggerChipProps) {
  const { icon: Icon, label: fallback } = triggerMeta[kind]
  const text = label ?? fallback
  if (variant === "icon") {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={detail ? `${text}: ${detail}` : text}
              className={cn(
                "inline-flex size-5 shrink-0 cursor-default items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                className
              )}
            />
          }
        >
          <Icon className="size-3.5" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>
          {text}
          {detail ? ` · ${detail}` : ""}
        </TooltipContent>
      </Tooltip>
    )
  }
  return (
    <span
      title={detail}
      className={cn(
        variant === "chip"
          ? cn(chipClass, "font-sans text-xs")
          : "inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground [&>svg]:size-3.5 [&>svg]:shrink-0",
        className
      )}
    >
      <Icon aria-hidden />
      <span className="truncate">{text}</span>
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/* Environment                                                                 */
/* -------------------------------------------------------------------------- */

/** Display name of an environment tier. */
export const tierLabel: Record<EnvironmentTier, string> = {
  production: "Production",
  staging: "Staging",
  development: "Development",
  shadow: "Shadow",
}

/** "Production", "Staging", "Development", "Shadow". */
export function environmentTierLabel(tier: EnvironmentTier) {
  return tierLabel[tier]
}

/** Tone for an environment tier; same mapping as `stateTone`. */
export function environmentTierTone(tier: EnvironmentTier): Tone {
  return toneForState(tier)
}

export interface EnvChipProps {
  /** Environment display name, e.g. "Agents · Production US". */
  name: string
  tier: EnvironmentTier
  /** Show a lock mark (the environment has a deploy lock). */
  locked?: boolean
  /** Show a snowflake mark (a freeze window is active). */
  frozen?: boolean
  size?: "sm" | "default"
  className?: string
}

/**
 * Environment pill tinted by tier. The marker is a small square, not a dot,
 * so it never reads as a status. Lock and freeze marks sit after the name.
 */
export function EnvChip({
  name,
  tier,
  locked = false,
  frozen = false,
  size = "default",
  className,
}: EnvChipProps) {
  const tone = environmentTierTone(tier)
  const marks = [locked && "locked", frozen && "deploy freeze active"].filter(
    Boolean
  )
  return (
    <Badge
      variant="outline"
      data-tier={tier}
      title={`${name} · ${tierLabel[tier]}${marks.length ? ` · ${marks.join(", ")}` : ""}`}
      className={cn(
        "max-w-full min-w-0 gap-1.5 font-medium",
        size === "sm" && "h-4.5 gap-1 px-1.5 text-2xs leading-none",
        toneClasses[tone].badge,
        className
      )}
    >
      <span
        aria-hidden
        className={cn("size-1.5 shrink-0 rounded-[2px]", toneClasses[tone].dot)}
      />
      <span className="truncate">{name}</span>
      {locked && <LockIcon aria-label="Locked" className="opacity-80" />}
      {frozen && (
        <SnowflakeIcon aria-label="Deploy freeze" className="opacity-80" />
      )}
    </Badge>
  )
}

/* -------------------------------------------------------------------------- */
/* Live                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Pulsing dot with an optional label ("Live", "3 running"). Use it once per
 * surface to say "this view is updating"; statuses use `RunStatusIcon`.
 */
export function LiveDot({
  label,
  tone = "progress",
  className,
}: {
  label?: React.ReactNode
  tone?: Tone
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        toneClasses[tone].text,
        className
      )}
    >
      <StatusDot tone={tone} pulse label={label ? undefined : "Live"} />
      {label}
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/* Pipeline kind                                                               */
/* -------------------------------------------------------------------------- */

const kindMeta: Record<PipelineKind, { icon: LucideIcon; hint: string }> = {
  CI: { icon: InfinityIcon, hint: "Continuous integration" },
  CD: { icon: RocketIcon, hint: "Continuous delivery" },
  Release: { icon: TagIcon, hint: "Release pipeline" },
  Scheduled: { icon: CalendarClockIcon, hint: "Scheduled pipeline" },
  Eval: { icon: FlaskConicalIcon, hint: "Evaluation pipeline" },
}

/** Lucide icon for a pipeline kind. */
export function pipelineKindIcon(kind: PipelineKind): LucideIcon {
  return kindMeta[kind].icon
}

/**
 * Pipeline kind (CI, CD, Release, Scheduled, Eval) as a neutral outline badge
 * with an icon. Deliberately colourless: colour is reserved for status.
 */
export function KindBadge({
  kind,
  size = "default",
  className,
}: {
  kind: PipelineKind
  size?: "sm" | "default"
  className?: string
}) {
  const { icon: Icon, hint } = kindMeta[kind]
  return (
    <Badge
      variant="outline"
      title={hint}
      className={cn(
        "gap-1 bg-card font-medium text-foreground/80 [&>svg]:text-muted-foreground",
        size === "sm" && "h-4.5 px-1.5 text-2xs leading-none",
        className
      )}
    >
      <Icon aria-hidden />
      {kind}
    </Badge>
  )
}

/* -------------------------------------------------------------------------- */
/* Job kind                                                                    */
/* -------------------------------------------------------------------------- */

const jobKindMeta: Record<JobKind, { icon: LucideIcon; label: string }> = {
  lint: { icon: ListChecksIcon, label: "Lint" },
  test: { icon: TestTubeDiagonalIcon, label: "Test" },
  integration: { icon: CableIcon, label: "Integration test" },
  build: { icon: HammerIcon, label: "Build" },
  publish: { icon: CloudUploadIcon, label: "Publish" },
  scan: { icon: ShieldCheckIcon, label: "Security scan" },
  eval: { icon: FlaskConicalIcon, label: "Evaluation" },
  verify: { icon: BadgeCheckIcon, label: "Verify" },
  approval: { icon: UserCheckIcon, label: "Manual approval" },
  deploy: { icon: RocketIcon, label: "Deploy" },
  smoke: { icon: ActivityIcon, label: "Smoke test" },
  plan: { icon: FileDiffIcon, label: "Plan" },
  package: { icon: PackageIcon, label: "Package" },
  notify: { icon: BellIcon, label: "Notify" },
}

/** Human label for a job kind: "Security scan", "Manual approval"... */
export function jobKindLabel(kind: JobKind) {
  return jobKindMeta[kind].label
}

/**
 * Icon for what a job does (lint, test, build, scan, deploy...). The graph
 * uses it on definition nodes; use it in job lists and step headers too.
 */
export function JobKindIcon({
  kind,
  className,
}: {
  kind: JobKind
  className?: string
}) {
  const Icon = jobKindMeta[kind].icon
  return (
    <Icon
      aria-hidden
      className={cn("size-3.5 shrink-0 text-muted-foreground", className)}
    />
  )
}
