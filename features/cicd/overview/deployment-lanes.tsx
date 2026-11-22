"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import { ArrowRightIcon, RocketIcon, SnowflakeIcon } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { StatusDot } from "@/components/shared/status-badge"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { DeploymentStatusIcon, EnvChip } from "@/features/cicd/kit"
import {
  activeFreezeFor,
  deploymentTime,
  environmentLanes,
  type CicdDeployment,
  type CicdDeploymentStatus,
  type CicdEnvironment,
  type CicdFreezeWindow,
  type Repository,
} from "@/lib/data/cicd"
import { NOW } from "@/lib/data/seed"
import { getUser } from "@/lib/data/users"
import { formatDate, formatDateTime } from "@/lib/format"

import type { OverviewPeriod } from "./period"
import { freezeSpans, laneWindow, type LaneWindow } from "./selectors"

/** Failures and live work draw on top where markers touch. */
const stackOrder: Record<CicdDeploymentStatus, number> = {
  Canceled: 0,
  Succeeded: 1,
  "Waiting approval": 2,
  "In progress": 3,
  "Rolled back": 4,
  Failed: 5,
}

const legend: CicdDeploymentStatus[] = [
  "Succeeded",
  "Failed",
  "Rolled back",
  "In progress",
  "Waiting approval",
  "Canceled",
]

const LANE_GRID = "var(--lane-label) minmax(0,1fr) var(--lane-count)"

function percent(ms: number, lane: LaneWindow) {
  const p = ((ms - lane.startMs) / (lane.endMs - lane.startMs)) * 100
  return Math.min(99.4, Math.max(0.6, p))
}

/** Small screens scroll the lanes; start them at the newest day. */
function scrollToNow(el: HTMLDivElement | null) {
  if (el) el.scrollLeft = el.scrollWidth
}

/** Weekend shading and day rules behind a lane. */
function DayGrid({ lane }: { lane: LaneWindow }) {
  return (
    <div aria-hidden className="absolute inset-0 flex">
      {lane.days.map((day, i) => (
        <span
          key={day.key}
          className={cn(
            "h-full flex-1",
            i > 0 && "border-l border-border/50",
            day.weekend && "bg-muted/50"
          )}
        />
      ))}
    </div>
  )
}

function Marker({
  deployment,
  repo,
  lane,
}: {
  deployment: CicdDeployment
  repo?: Repository
  lane: LaneWindow
}) {
  const at = deploymentTime(deployment)
  const label = `${repo?.name ?? deployment.repoId} ${deployment.version}`
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={`/cicd/environments?deployment=${deployment.id}`}
            aria-label={`${label}, ${deployment.status}, ${formatDateTime(at)}`}
            data-deployment={deployment.id}
            data-status={deployment.status}
            className="group/mark absolute top-1/2 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none hover:z-20 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring/70"
            style={{
              left: `${percent(new Date(at).getTime(), lane)}%`,
              zIndex: stackOrder[deployment.status],
            }}
          />
        }
      >
        <span className="flex rounded-full bg-card ring-2 ring-card transition-transform group-hover/mark:scale-125 group-focus-visible/mark:scale-125 motion-reduce:transition-none">
          <DeploymentStatusIcon
            status={deployment.status}
            decorative
            className="size-3.5"
          />
        </span>
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start gap-0 text-left">
        <span className="font-medium">
          {repo?.name ?? deployment.repoId}{" "}
          <span className="font-mono text-2xs">{deployment.version}</span>
        </span>
        <span className="opacity-80">
          {deployment.rollbackOf ? "Rollback · " : ""}
          {deployment.status} · {deployment.strategy} ·{" "}
          {getUser(deployment.deployedById)?.name ?? "automation"}
        </span>
        <span className="tabular-nums opacity-80">{formatDateTime(at)}</span>
      </TooltipContent>
    </Tooltip>
  )
}

function Lane({
  env,
  deployments,
  repositories,
  freezeWindows,
  lane,
}: {
  env: CicdEnvironment
  deployments: CicdDeployment[]
  repositories: Repository[]
  freezeWindows: CicdFreezeWindow[]
  lane: LaneWindow
}) {
  const own = deployments
    .filter((d) => d.envId === env.id)
    .filter((d) => {
      const ms = new Date(deploymentTime(d)).getTime()
      return ms >= lane.startMs && ms <= lane.endMs
    })
  const bad = own.filter(
    (d) => d.status === "Failed" || d.status === "Rolled back"
  ).length
  const spans = freezeSpans(env.id, freezeWindows, lane)
  return (
    <div
      role="row"
      className="grid items-center gap-x-3"
      style={{ gridTemplateColumns: LANE_GRID }}
    >
      <div
        role="rowheader"
        className="sticky left-0 z-30 flex h-full min-w-0 items-center gap-2 bg-card"
      >
        <StatusDot state={env.health} label={`${env.name}: ${env.health}`} />
        <Link
          href={`/cicd/environments?env=${env.id}`}
          className="min-w-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <EnvChip
            name={env.name.replace(`${env.lane} · `, "")}
            tier={env.tier}
            locked={Boolean(env.lock)}
            frozen={Boolean(activeFreezeFor(env.id, freezeWindows))}
            size="sm"
            className="max-w-full"
          />
        </Link>
      </div>
      <div
        role="cell"
        className="relative h-9 overflow-hidden rounded-md bg-muted/25 ring-1 ring-border/60 ring-inset"
      >
        <DayGrid lane={lane} />
        {spans.map(({ window, startMs, endMs }) => (
          <Tooltip key={window.id}>
            <TooltipTrigger
              render={
                <Link
                  href={`/cicd/controls?tab=freezes&freeze=${window.id}`}
                  aria-label={`Freeze window ${window.name}, ${formatDate(window.start)} to ${formatDate(window.end)}`}
                  className="absolute inset-y-0 border-x border-info/40 bg-info/10 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset"
                  style={{
                    left: `${((startMs - lane.startMs) / (lane.endMs - lane.startMs)) * 100}%`,
                    width: `${((endMs - startMs) / (lane.endMs - lane.startMs)) * 100}%`,
                    backgroundImage:
                      "repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in oklch, var(--info) 22%, transparent) 5px 6px)",
                  }}
                />
              }
            />
            <TooltipContent className="flex-col items-start gap-0 text-left">
              <span className="flex items-center gap-1 font-medium">
                <SnowflakeIcon className="size-3" /> {window.name}
              </span>
              <span className="tabular-nums opacity-80">
                {formatDateTime(window.start)} to {formatDateTime(window.end)}
              </span>
              <span className="opacity-80">{window.reason}</span>
            </TooltipContent>
          </Tooltip>
        ))}
        {own.map((d) => (
          <Marker
            key={d.id}
            deployment={d}
            repo={repositories.find((r) => r.id === d.repoId)}
            lane={lane}
          />
        ))}
      </div>
      <div
        role="cell"
        className="text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums"
      >
        <span className="font-medium text-foreground">{own.length}</span>
        {bad > 0 && (
          <span className="text-danger-text">
            {" "}
            · {bad}
            <span className="max-sm:sr-only"> bad</span>
          </span>
        )}
      </div>
    </div>
  )
}

/**
 * One lane per environment over the page period: every deployment as a
 * status glyph at the time it finished, freeze windows as hatched bands,
 * weekends shaded. Markers open the deployment on the Environments page.
 */
export function DeploymentLanes({
  deployments,
  environments,
  repositories,
  freezeWindows,
  period,
}: {
  deployments: CicdDeployment[]
  environments: CicdEnvironment[]
  repositories: Repository[]
  freezeWindows: CicdFreezeWindow[]
  period: OverviewPeriod
}) {
  const lane = React.useMemo(() => laneWindow(period.runDays), [period.runDays])
  const inWindow = deployments.filter((d) => {
    const ms = new Date(deploymentTime(d)).getTime()
    return ms >= lane.startMs && ms <= lane.endMs
  })
  const settled = inWindow.filter(
    (d) =>
      d.status === "Succeeded" ||
      d.status === "Failed" ||
      d.status === "Rolled back"
  )
  const good = settled.filter((d) => d.status === "Succeeded").length
  const rollbacks = inWindow.filter((d) => d.rollbackOf).length
  const present = new Set(inWindow.map((d) => d.status))
  const hasFreeze = environments.some(
    (e) => freezeSpans(e.id, freezeWindows, lane).length > 0
  )
  const step = lane.days.length <= 8 ? 1 : lane.days.length <= 16 ? 2 : 5
  const nowPct =
    ((NOW.getTime() - lane.startMs) / (lane.endMs - lane.startMs)) * 100

  return (
    <Card>
      <CardHeader>
        <CardTitle>Deployment activity</CardTitle>
        <CardDescription className="tabular-nums">
          {inWindow.length} deployments across {environments.length}{" "}
          environments, last {period.runDays} days
          {settled.length
            ? ` · ${Math.round((good / settled.length) * 100)}% succeeded`
            : ""}
          {rollbacks
            ? ` · ${rollbacks} rollback${rollbacks === 1 ? "" : "s"}`
            : ""}
        </CardDescription>
        <CardAction>
          <Link
            href="/cicd/environments"
            className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
          >
            Environments <ArrowRightIcon className="size-3" />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {inWindow.length === 0 ? (
          <EmptyState
            bare
            size="sm"
            icon={<RocketIcon />}
            title="No deployments in this period"
            description="Deployments appear here as soon as a CD run or a manual promotion finishes."
          />
        ) : (
          <div ref={scrollToNow} className="isolate overflow-x-auto pb-1">
            <div
              role="table"
              aria-label="Deployments per environment over time"
              className="relative flex min-w-[36rem] flex-col gap-1.5 [--lane-count:2.75rem] [--lane-label:7.75rem] sm:[--lane-count:4.5rem] sm:[--lane-label:10rem]"
            >
              {environmentLanes(environments).map((group) => (
                <div
                  key={group.lane}
                  role="rowgroup"
                  className="flex flex-col gap-1.5"
                >
                  <Eyebrow as="div" className="sticky left-0 w-fit pt-1.5">
                    {group.lane}
                  </Eyebrow>
                  {group.environments.map((env) => (
                    <Lane
                      key={env.id}
                      env={env}
                      deployments={deployments}
                      repositories={repositories}
                      freezeWindows={freezeWindows}
                      lane={lane}
                    />
                  ))}
                </div>
              ))}
              <div
                aria-hidden
                className="grid gap-x-3"
                style={{
                  gridTemplateColumns: LANE_GRID,
                }}
              >
                <span className="sticky left-0 z-30 bg-card" />
                <div className="relative h-5">
                  {lane.days.map((day, i) =>
                    i % step === 0 ? (
                      <span
                        key={day.key}
                        className="absolute top-1 text-2xs whitespace-nowrap text-muted-foreground tabular-nums"
                        style={{ left: `${(i / lane.days.length) * 100}%` }}
                      >
                        {day.label}
                      </span>
                    ) : null
                  )}
                  <span
                    className="absolute top-0 h-1.5 w-px bg-foreground/50"
                    style={{ left: `${nowPct}%` }}
                  />
                  <span
                    className="absolute top-1 -translate-x-full pr-1 text-2xs font-medium text-foreground"
                    style={{ left: `${nowPct}%` }}
                  >
                    now
                  </span>
                </div>
                <span />
              </div>
            </div>
          </div>
        )}
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {legend
            .filter((s) => present.has(s))
            .map((status) => (
              <li key={status} className="inline-flex items-center gap-1.5">
                <DeploymentStatusIcon
                  status={status}
                  decorative
                  className="size-3.5"
                />
                {status}
              </li>
            ))}
          {hasFreeze && (
            <li className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="h-3 w-4 rounded-[3px] border border-info/40 bg-info/10"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(135deg, transparent 0 3px, color-mix(in oklch, var(--info) 30%, transparent) 3px 4px)",
                }}
              />
              Freeze window
            </li>
          )}
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-4 rounded-[3px] bg-muted" />
            Weekend
          </li>
        </ul>
      </CardContent>
    </Card>
  )
}
