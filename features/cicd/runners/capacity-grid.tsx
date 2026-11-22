"use client"

import Link from "next/link"
import { cn } from "cn"
import {
  ArrowDownToLineIcon,
  ArrowRightIcon,
  LoaderIcon,
  PauseIcon,
  PowerOffIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react"

import { StateBadge } from "@/components/shared/status-badge"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import type { PipelineRun, Runner } from "@/lib/data/cicd"

import { DurationText, KitMotion, TimeAgo } from "../kit"
import {
  currentJobOf,
  displayStatus,
  isOutdated,
  type RunnerDisplayStatus,
} from "./fleet"

/**
 * How one runner cell is drawn. Shape and glyph change with the state as
 * well as the fill, so the grid still reads without colour: busy is solid
 * with a bolt, idle is an open cell, draining is amber with a down arrow,
 * provisioning is dashed with a spinner, paused and offline are recessed.
 */
export const cellStyle: Record<
  RunnerDisplayStatus,
  { cell: string; icon?: LucideIcon; iconClass?: string; hint: string }
> = {
  Busy: {
    cell: "border-brand bg-brand text-brand-foreground shadow-xs",
    icon: ZapIcon,
    hint: "Running a job",
  },
  Idle: {
    cell: "border-success/45 bg-success/10 text-success-text",
    hint: "Online and free",
  },
  Draining: {
    cell: "border-warning/60 bg-warning/20 text-warning-text",
    icon: ArrowDownToLineIcon,
    hint: "Finishing up, takes no new jobs",
  },
  Provisioning: {
    cell: "border-dashed border-info/60 bg-info/10 text-info-text",
    icon: LoaderIcon,
    iconClass: "animate-spin motion-reduce:animate-none",
    hint: "Starting up",
  },
  Paused: {
    cell: "border-warning/40 bg-muted text-warning-text",
    icon: PauseIcon,
    hint: "Held out of scheduling",
  },
  Offline: {
    cell: "border-border bg-muted text-muted-foreground/70",
    icon: PowerOffIcon,
    hint: "Not reachable",
  },
}

/**
 * Runners in machine order. The order never depends on state, so a cell
 * stays where it is while its runner goes busy and idle: the grid reads as a
 * map of the pool and a pointer aimed at a cell does not lose it.
 */
export function sortForGrid(members: Runner[]) {
  return [...members].sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * One cell per runner, plus open slots up to the autoscaling ceiling, so
 * saturation and headroom are visible at a glance. Hovering a cell shows what
 * the runner is doing with a link to its run; clicking opens the runner.
 */
export function CapacityGrid({
  members,
  runs,
  paused,
  slots,
  onOpenRunner,
  size = "md",
  className,
}: {
  members: Runner[]
  runs: PipelineRun[]
  paused: string[]
  /** Total slots to draw; extra ones render as empty headroom. */
  slots?: number
  onOpenRunner: (id: string) => void
  size?: "sm" | "md"
  className?: string
}) {
  const ordered = sortForGrid(members)
  const empty = Math.max(0, (slots ?? 0) - ordered.length)
  const box = size === "sm" ? "size-5 rounded-[5px]" : "size-6 rounded-md"
  const glyph = size === "sm" ? "size-2.5" : "size-3"
  return (
    <div
      role="list"
      aria-label="Runners by state"
      className={cn("grid w-fit grid-cols-8 gap-1.5", className)}
    >
      <KitMotion />
      {ordered.map((r) => {
        const status = displayStatus(r, paused)
        const style = cellStyle[status]
        const Icon = style.icon
        const current = currentJobOf(r, runs)
        return (
          <span key={r.id} role="listitem" className="inline-flex">
            <HoverCard>
              <HoverCardTrigger
                delay={80}
                closeDelay={80}
                render={
                  <button
                    type="button"
                    onClick={() => onOpenRunner(r.id)}
                    aria-label={`${r.name}: ${status}${current ? `, ${current.job.name}` : ""}`}
                    data-runner={r.id}
                    data-status={status}
                    className={cn(
                      "relative inline-flex shrink-0 items-center justify-center border transition-transform outline-none hover:scale-110 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none motion-reduce:hover:scale-100",
                      box,
                      style.cell
                    )}
                  />
                }
              >
                {Icon ? (
                  <Icon
                    aria-hidden
                    strokeWidth={2.5}
                    className={cn(
                      glyph,
                      style.iconClass,
                      status === "Busy" && "cicd-breathe"
                    )}
                  />
                ) : (
                  <span
                    aria-hidden
                    className="size-1.5 rounded-full bg-current opacity-70"
                  />
                )}
                {isOutdated(r.version) && (
                  <span
                    aria-hidden
                    className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-warning ring-2 ring-card"
                  />
                )}
              </HoverCardTrigger>
              <HoverCardContent side="top" className="w-72 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-xs font-medium">
                    {r.name}
                  </span>
                  <StateBadge state={status} size="sm" />
                </div>
                {current ? (
                  <div className="mt-2 space-y-1.5 border-t pt-2 text-xs">
                    <p className="truncate font-medium">{current.job.name}</p>
                    <p className="truncate text-muted-foreground">
                      {current.pipelineName} #{current.run.number} ·{" "}
                      <span className="font-mono">{current.run.branch}</span>
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground tabular-nums">
                        <DurationText seconds={current.job.elapsedSec} /> of ~
                        <DurationText seconds={current.job.durationSec} />
                      </span>
                      <Link
                        href={`/cicd/runs/${current.run.id}`}
                        className="inline-flex items-center gap-1 font-medium text-brand underline-offset-4 hover:underline"
                      >
                        Open run <ArrowRightIcon className="size-3" />
                      </Link>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 border-t pt-2 text-xs leading-relaxed text-muted-foreground">
                    {r.note ?? style.hint}
                    {status !== "Provisioning" && (
                      <>
                        {" · last seen "}
                        <TimeAgo iso={r.lastSeen} />
                      </>
                    )}
                  </p>
                )}
                {isOutdated(r.version) && (
                  <p className="mt-1.5 text-2xs text-warning-text">
                    Agent {r.version} is behind the fleet version.
                  </p>
                )}
              </HoverCardContent>
            </HoverCard>
          </span>
        )
      })}
      {Array.from({ length: empty }, (_, i) => (
        <span
          key={`slot-${i}`}
          role="listitem"
          aria-label="Open autoscaling slot"
          title="Headroom: the autoscaler can add a runner here"
          className={cn(
            "inline-flex shrink-0 border border-dashed border-border/80",
            box
          )}
        />
      ))}
    </div>
  )
}

/** Key for the capacity grid; rendered once per section. */
export function CapacityLegend({ className }: { className?: string }) {
  const items: RunnerDisplayStatus[] = [
    "Busy",
    "Idle",
    "Draining",
    "Provisioning",
    "Offline",
  ]
  return (
    <ul
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground",
        className
      )}
    >
      {items.map((s) => {
        const style = cellStyle[s]
        const Icon = style.icon
        return (
          <li key={s} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn(
                "inline-flex size-3.5 items-center justify-center rounded-[4px] border",
                style.cell
              )}
            >
              {Icon && <Icon className="size-2" strokeWidth={3} />}
            </span>
            {s}
          </li>
        )
      })}
      <li className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className="size-3.5 rounded-[4px] border border-dashed border-border"
        />
        Headroom
      </li>
    </ul>
  )
}
