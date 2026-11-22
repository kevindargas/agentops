"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  ArrowRightIcon,
  CheckIcon,
  CopyPlusIcon,
  ExternalLinkIcon,
  LockIcon,
  LockOpenIcon,
  MoreHorizontalIcon,
  PanelRightOpenIcon,
  RouteIcon,
  SnowflakeIcon,
  Undo2Icon,
  UploadCloudIcon,
} from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { StatusDot } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  activeFreezeFor,
  environmentLanes,
  pipelinesForRepo,
  repositoriesForLane,
  type CicdEnvironment,
  type CicdFreezeWindow,
} from "@/lib/data/cicd"
import { getUser } from "@/lib/data/users"
import { formatDateTime } from "@/lib/format"

import { engineNow } from "../engine"
import {
  DeploymentStatusIcon,
  EnvChip,
  KitMotion,
  ProviderIcon,
  TimeAgo,
  chipClass,
  shortSha,
} from "../kit"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  freezeWindowStore,
  pipelineStore,
} from "../store"
import { useEnvironmentActions } from "./actions"
import {
  promotableCount,
  repoName,
  serviceLines,
  shortEnvName,
  type Drift,
  type LaneSegment,
  type LaneStop,
  type ServiceLine,
} from "./selectors"

/**
 * Promotion lanes: one card per lane, one line per service, one stop per
 * environment. The line between two stops carries the drift between them and
 * the Promote action, so "what is running where" and "what is waiting to
 * ship" read off one picture.
 */
export function PromotionLanes() {
  const envs = environmentStore.use()
  const deployments = deploymentStore.use()
  const artifacts = artifactStore.use()
  const freezes = freezeWindowStore.use()
  const lanes = environmentLanes(envs)

  if (!lanes.length)
    return (
      <EmptyState
        title="No environments"
        description="Environments appear here once a pipeline deploys into one."
        icon={<RouteIcon />}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <KitMotion />
      {lanes.map(({ lane, environments }) => (
        <Lane
          key={lane}
          lane={lane}
          environments={environments}
          lines={serviceLines(
            environments,
            repositoriesForLane(lane, envs, deployments),
            deployments,
            artifacts
          )}
          freezes={freezes}
        />
      ))}
      <Legend />
    </div>
  )
}

const gridClass =
  "grid grid-cols-[repeat(var(--stops),11.5rem)] md:grid-cols-[12.5rem_repeat(var(--stops),minmax(11.5rem,1fr))]"

/** Hatch drawn down a whole column while its environment is locked or frozen. */
function columnTint(locked: boolean, frozen: boolean) {
  if (locked)
    return "bg-[repeating-linear-gradient(135deg,transparent_0_7px,color-mix(in_oklch,var(--warning)_14%,transparent)_7px_8px)]"
  if (frozen)
    return "bg-[repeating-linear-gradient(135deg,transparent_0_7px,color-mix(in_oklch,var(--info)_12%,transparent)_7px_8px)]"
  return undefined
}

function Lane({
  lane,
  environments,
  lines,
  freezes,
}: {
  lane: string
  environments: CicdEnvironment[]
  lines: ServiceLine[]
  freezes: CicdFreezeWindow[]
}) {
  const now = engineNow()
  const freezeOf = (env: CicdEnvironment) =>
    activeFreezeFor(env.id, freezes, now)
  const promotable = promotableCount(lines)
  const locked = environments.filter((e) => e.lock).length
  const frozen = environments.filter((e) => freezeOf(e)).length
  const style = { "--stops": environments.length } as React.CSSProperties

  return (
    <section
      aria-label={`${lane} lane`}
      className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3">
        <h2 className="font-heading text-base leading-snug font-medium">
          {lane} lane
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {lines.length} service{lines.length === 1 ? "" : "s"} ·{" "}
          {environments.length} environments
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
          {locked > 0 && (
            <span className="inline-flex items-center gap-1 text-warning-text">
              <LockIcon className="size-3" /> {locked} locked
            </span>
          )}
          {frozen > 0 && (
            <span className="inline-flex items-center gap-1 text-info-text">
              <SnowflakeIcon className="size-3" /> {frozen} frozen
            </span>
          )}
          <span>
            {promotable === 0
              ? "Nothing waiting to be promoted"
              : `${promotable} promotion${promotable === 1 ? "" : "s"} available`}
          </span>
        </span>
      </header>

      <div className="overflow-x-auto">
        <div className="min-w-max md:min-w-0" style={style}>
          <div className={cn(gridClass, "border-b bg-muted/30")}>
            <div className="hidden items-end px-4 py-2.5 md:flex">
              <Eyebrow as="span">Service</Eyebrow>
            </div>
            {environments.map((env) => (
              <StopHeader key={env.id} env={env} freeze={freezeOf(env)} />
            ))}
          </div>
          {lines.length === 0 ? (
            <EmptyState
              bare
              size="sm"
              title="No services deployed in this lane"
              description="Run a CD pipeline to put its first build on the line."
              icon={<RouteIcon />}
            />
          ) : (
            <ul className="divide-y">
              {lines.map((line) => (
                <li
                  key={line.repo.id}
                  className={cn(
                    gridClass,
                    "transition-colors hover:bg-muted/25"
                  )}
                >
                  <ServiceLabel line={line} />
                  {line.stops.map((stop, i) => (
                    <StopCell
                      key={stop.env.id}
                      line={line}
                      index={i}
                      stop={stop}
                      tint={columnTint(
                        Boolean(stop.env.lock),
                        Boolean(freezeOf(stop.env))
                      )}
                    />
                  ))}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* Column header                                                               */
/* -------------------------------------------------------------------------- */

function StopHeader({
  env,
  freeze,
}: {
  env: CicdEnvironment
  freeze?: CicdFreezeWindow
}) {
  const actions = useEnvironmentActions()
  const name = shortEnvName(env)
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 px-3 py-2.5",
        columnTint(Boolean(env.lock), Boolean(freeze))
      )}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => actions.openEnvironment(env.id)}
          className="min-w-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label={`Open ${env.name}`}
        >
          <EnvChip
            name={name}
            tier={env.tier}
            locked={Boolean(env.lock)}
            frozen={Boolean(freeze)}
            className="cursor-pointer transition-shadow hover:shadow-sm"
          />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                className="ml-auto text-muted-foreground"
                aria-label={`Actions for ${env.name}`}
              />
            }
          >
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => actions.openEnvironment(env.id)}>
              <PanelRightOpenIcon /> Open details
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => actions.openEnvironment(env.id, "protection")}
            >
              <CheckIcon /> Protection rules
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => actions.toggleLock(env.id)}>
              {env.lock ? (
                <>
                  <LockOpenIcon /> Unlock
                </>
              ) : (
                <>
                  <LockIcon /> Lock
                </>
              )}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => actions.rollback({ envId: env.id })}
            >
              <Undo2Icon /> Roll back…
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              render={
                <a href={env.url} target="_blank" rel="noreferrer noopener" />
              }
            >
              <ExternalLinkIcon /> Open URL
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex min-w-0 items-center gap-1.5 text-2xs text-muted-foreground">
        <StatusDot state={env.health} />
        <span className={cn(env.health !== "Healthy" && "text-foreground")}>
          {env.health}
        </span>
        <span aria-hidden>·</span>
        <span className="truncate font-mono">{env.region}</span>
      </div>
      {env.lock ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={() => actions.toggleLock(env.id)}
                className="truncate rounded-xs text-left text-2xs text-warning-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
              />
            }
          >
            Locked by {getUser(env.lock.lockedById)?.name ?? "someone"}
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {env.lock.reason}
          </TooltipContent>
        </Tooltip>
      ) : freeze ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Link
                href={`/cicd/controls?tab=freezes&freeze=${freeze.id}`}
                className="truncate rounded-xs text-2xs text-info-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
              />
            }
          >
            Frozen: {freeze.name}
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {freeze.reason} Ends {formatDateTime(freeze.end)}.
          </TooltipContent>
        </Tooltip>
      ) : (
        <span className="truncate text-2xs text-muted-foreground/80">
          {env.protection.requiredApprovals > 0
            ? `${env.protection.requiredApprovals} approval${env.protection.requiredApprovals === 1 ? "" : "s"} to deploy`
            : "Deploys without approval"}
        </span>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Service label                                                               */
/* -------------------------------------------------------------------------- */

function ServiceLabel({ line }: { line: ServiceLine }) {
  const actions = useEnvironmentActions()
  const pipelines = pipelinesForRepo(line.repo.id, pipelineStore.use())
  const pipeline =
    pipelines.find((p) => p.kind === "CD") ??
    pipelines.find((p) => p.kind === "CI")
  const first = line.stops[0]
  const newer =
    line.inbound.kind === "ahead"
      ? line.inbound.commits
      : line.inbound.kind === "never"
        ? 1
        : 0
  return (
    <div className="col-span-full min-w-0 px-3 pt-3 md:col-span-1 md:px-4 md:py-3">
      <div className="sticky left-3 flex w-fit max-w-[calc(100vw-4rem)] flex-wrap items-center gap-x-2 gap-y-1 md:static md:max-w-none md:flex-col md:items-start md:gap-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <ProviderIcon provider={line.repo.provider} />
          {pipeline ? (
            <Link
              href={`/cicd/pipelines/${pipeline.id}`}
              className="truncate text-sm font-medium underline-offset-4 hover:underline"
              title={`${line.repo.fullName} · open ${pipeline.name}`}
            >
              {line.repo.name}
            </Link>
          ) : (
            <span className="truncate text-sm font-medium">
              {line.repo.name}
            </span>
          )}
        </span>
        {line.latest && (
          <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
            <span className="hidden md:inline">Latest build</span>
            <Link
              href={`/cicd/artifacts?artifact=${line.latest.id}`}
              className={cn(chipClass, "hover:bg-muted/70")}
              title={`Newest image: ${line.latest.version}`}
            >
              {line.latest.version}
            </Link>
          </span>
        )}
        {newer > 0 && first && !first.pending && line.latest && (
          <Button
            variant="ghost"
            size="xs"
            className="-ml-1.5 text-muted-foreground hover:text-foreground"
            onClick={() =>
              actions.deploy({
                repoId: line.repo.id,
                targetEnvId: first.env.id,
                artifactId: line.latest?.id,
              })
            }
          >
            <UploadCloudIcon />
            Deploy to {shortEnvName(first.env)}
            {line.inbound.kind === "ahead" && (
              <span className="tabular-nums">· +{newer}</span>
            )}
          </Button>
        )}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Track                                                                       */
/* -------------------------------------------------------------------------- */

type TrackLook = "travelled" | "waiting" | "flow" | "gate" | "idle"

function segmentLook(segment: LaneSegment | undefined): TrackLook {
  if (!segment) return "idle"
  if (segment.to.pending?.status === "In progress") return "flow"
  if (segment.to.pending?.status === "Waiting approval") return "gate"
  switch (segment.drift.kind) {
    case "in-sync":
    case "behind":
      return "travelled"
    case "ahead":
    case "never":
      return "waiting"
    default:
      return "idle"
  }
}

const lookStroke: Record<TrackLook, string> = {
  travelled: "stroke-foreground/45",
  waiting: "stroke-muted-foreground/60 [stroke-dasharray:3_5]",
  flow: "stroke-brand cicd-flow",
  gate: "stroke-warning [stroke-dasharray:6_4]",
  idle: "stroke-border [stroke-dasharray:1_5]",
}

function TrackLine({
  look,
  className,
}: {
  look: TrackLook
  className?: string
}) {
  return (
    <svg
      aria-hidden
      className={cn("h-0.5 overflow-visible", className)}
      preserveAspectRatio="none"
    >
      <line
        x1="0"
        y1="1"
        x2="100%"
        y2="1"
        strokeWidth="2"
        strokeLinecap="round"
        className={lookStroke[look]}
      />
    </svg>
  )
}

/** The segment whose line crosses column `index` (into it, or passing a spur). */
function segmentInto(line: ServiceLine, index: number) {
  const stop = line.stops[index]
  if (!stop.spur) return line.segments.get(stop.env.id)
  const next = line.stops.slice(index + 1).find((s) => !s.spur)
  const seg = next ? line.segments.get(next.env.id) : undefined
  return seg && line.stops.indexOf(seg.from) < index ? seg : undefined
}

/** The segment leaving column `index` towards the next stop on the main line. */
function segmentOutOf(line: ServiceLine, index: number) {
  const stop = line.stops[index]
  if (stop.spur) return segmentInto(line, index)
  const next = line.stops.slice(index + 1).find((s) => !s.spur)
  const seg = next ? line.segments.get(next.env.id) : undefined
  return seg && seg.from === stop ? seg : undefined
}

function StationMark({ stop }: { stop: LaneStop }) {
  const headline = stop.pending ?? stop.setback
  if (headline)
    return (
      <span className="grid size-4 shrink-0 place-items-center rounded-full bg-card">
        <DeploymentStatusIcon status={headline.status} className="size-4" />
      </span>
    )
  return (
    <span
      aria-hidden
      className={cn(
        "size-4 shrink-0 rounded-full border-2 bg-card",
        stop.current
          ? "border-foreground/70"
          : "border-dashed border-muted-foreground/40",
        stop.spur && "size-3.5 border-[1.5px]"
      )}
    />
  )
}

function StopCell({
  line,
  index,
  stop,
  tint,
}: {
  line: ServiceLine
  index: number
  stop: LaneStop
  tint?: string
}) {
  const incoming = segmentInto(line, index)
  const outgoing = segmentOutOf(line, index)
  const inLook: TrackLook =
    index === 0
      ? line.inbound.kind === "in-sync"
        ? "travelled"
        : "idle"
      : segmentLook(incoming)
  const spurSegment = stop.spur ? line.segments.get(stop.env.id) : undefined

  return (
    <div
      className={cn("relative flex min-w-0 flex-col gap-1.5 pt-3 pb-3", tint)}
    >
      <div className="flex h-6 items-center">
        <TrackLine look={inLook} className="w-3 shrink-0" />
        {stop.spur ? (
          <TrackLine look={inLook} className="w-4 shrink-0" />
        ) : (
          <StationMark stop={stop} />
        )}
        <div className="relative flex h-6 min-w-0 flex-1 items-center">
          {outgoing && (
            <TrackLine look={segmentLook(outgoing)} className="w-full" />
          )}
          {outgoing && !stop.spur && (
            <SegmentLabel line={line} segment={outgoing} />
          )}
        </div>
      </div>
      {stop.spur && (
        <span
          aria-hidden
          className="absolute top-6 left-[calc(0.75rem+7px)] h-[18px] w-0.5 rounded-full bg-border"
        />
      )}
      <div
        className={cn("flex min-w-0 gap-2 pr-3", stop.spur ? "pl-3" : "pl-3")}
      >
        {stop.spur && (
          <span className="mt-0.5 flex w-4 shrink-0 justify-center">
            <StationMark stop={stop} />
          </span>
        )}
        <StopBody line={line} stop={stop} spurSegment={spurSegment} />
      </div>
    </div>
  )
}

function driftSentence(segment: LaneSegment, service: string) {
  const from = shortEnvName(segment.from.env)
  const to = shortEnvName(segment.to.env)
  const d = segment.drift
  switch (d.kind) {
    case "ahead":
      return `${from} is ${d.commits} commit${d.commits === 1 ? "" : "s"} ahead of ${to}`
    case "behind":
      return `${to} runs a newer build than ${from} (${d.commits} commit${d.commits === 1 ? "" : "s"})`
    case "never":
      return `${service} has not reached ${to} yet`
    case "in-sync":
      return `${from} and ${to} run the same build`
    default:
      return `Nothing in ${from} to promote`
  }
}

function driftText(drift: Drift) {
  switch (drift.kind) {
    case "ahead":
      return `${drift.commits} ahead`
    case "behind":
      return `${drift.commits} behind`
    case "never":
      return "not yet"
    case "in-sync":
      return "in sync"
    default:
      return ""
  }
}

/** The pill that sits on the connector: drift, and the action it implies. */
function SegmentLabel({
  line,
  segment,
}: {
  line: ServiceLine
  segment: LaneSegment
}) {
  const actions = useEnvironmentActions()
  const pending = segment.to.pending
  const sentence = driftSentence(segment, line.repo.name)
  const base =
    "absolute left-1.5 inline-flex h-5 max-w-[calc(100%-0.5rem)] items-center gap-1 rounded-full bg-card text-2xs leading-none font-medium whitespace-nowrap tabular-nums"

  if (pending) {
    const rolling = pending.status === "In progress"
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={() => actions.openDeployment(pending.id)}
              className={cn(
                base,
                "border px-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                rolling
                  ? "border-brand/25 text-brand"
                  : "border-warning/35 text-warning-text"
              )}
            />
          }
        >
          <span className="truncate font-mono">{pending.version}</span>
          <span className="shrink-0">
            {rolling
              ? `${pending.progressPct}%`
              : `${pending.approvals.filter((a) => a.status === "Approved").length}/${pending.requiredApprovals}`}
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {rolling
            ? `${pending.version} is rolling out to ${segment.to.env.name}`
            : `${pending.version} waits for approval to ${segment.to.env.name}`}
        </TooltipContent>
      </Tooltip>
    )
  }

  if (segment.drift.kind === "ahead" || segment.drift.kind === "never")
    return (
      <span className={cn(base, "pl-1.5")}>
        <span
          className={cn(
            "text-foreground",
            segment.drift.kind === "never" && "text-muted-foreground"
          )}
        >
          {driftText(segment.drift)}
        </span>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="outline"
                size="xs"
                className="h-5 rounded-full px-1.5 text-2xs"
                aria-label={`Promote ${line.repo.name} from ${segment.from.env.name} to ${segment.to.env.name}`}
                onClick={() =>
                  actions.deploy({
                    repoId: line.repo.id,
                    sourceEnvId: segment.from.env.id,
                    targetEnvId: segment.to.env.id,
                    artifactId: segment.from.current?.artifactId,
                  })
                }
              />
            }
          >
            Promote <ArrowRightIcon />
          </TooltipTrigger>
          <TooltipContent>{sentence}</TooltipContent>
        </Tooltip>
      </span>
    )

  if (segment.drift.kind === "none") return null
  return (
    <span
      title={sentence}
      className={cn(base, "px-1.5 font-normal text-muted-foreground")}
    >
      {segment.drift.kind === "in-sync" && <CheckIcon className="size-3" />}
      {driftText(segment.drift)}
    </span>
  )
}

function StopBody({
  line,
  stop,
  spurSegment,
}: {
  line: ServiceLine
  stop: LaneStop
  spurSegment?: LaneSegment
}) {
  const actions = useEnvironmentActions()
  const { current, pending, setback } = stop
  const canMirror =
    spurSegment &&
    !pending &&
    (spurSegment.drift.kind === "ahead" || spurSegment.drift.kind === "never")

  return (
    <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
      {current ? (
        <>
          <button
            type="button"
            onClick={() => actions.openDeployment(current.id)}
            className={cn(
              chipClass,
              "cursor-pointer text-xs font-medium text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring/50"
            )}
            aria-label={`${line.repo.name} ${current.version} in ${stop.env.name}: open deployment ${current.id}`}
          >
            <span className="truncate">{current.version}</span>
          </button>
          <span className="flex max-w-full items-center gap-1.5 text-2xs text-muted-foreground">
            <span className="font-mono">{shortSha(current.sha)}</span>
            <span aria-hidden>·</span>
            <TimeAgo iso={current.finishedAt ?? current.startedAt} />
            <UserChip userId={current.deployedById} size="xs" hideName />
          </span>
        </>
      ) : (
        <span className="flex h-5 items-center text-xs text-muted-foreground/80">
          {stop.spur ? "Not mirrored" : "Not deployed"}
        </span>
      )}
      {pending && stop.spur && (
        <button
          type="button"
          onClick={() => actions.openDeployment(pending.id)}
          className="text-2xs font-medium text-brand hover:underline"
        >
          {pending.version} · {pending.progressPct}%
        </button>
      )}
      {setback && (
        <button
          type="button"
          onClick={() => actions.openDeployment(setback.id)}
          className={cn(
            "max-w-full truncate rounded-xs text-left text-2xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50",
            setback.status === "Canceled"
              ? "text-muted-foreground"
              : "text-danger-text"
          )}
        >
          <span className="font-mono">{setback.version}</span>{" "}
          {setback.status === "Rolled back"
            ? "rolled back"
            : setback.status === "Failed"
              ? "failed"
              : "rejected"}
        </button>
      )}
      {canMirror && spurSegment && (
        <Button
          variant="ghost"
          size="xs"
          className="-ml-2 h-5 text-2xs text-muted-foreground hover:text-foreground"
          title={driftSentence(spurSegment, repoName(line.repo.id))}
          onClick={() =>
            actions.deploy({
              repoId: line.repo.id,
              sourceEnvId: spurSegment.from.env.id,
              targetEnvId: stop.env.id,
              artifactId: spurSegment.from.current?.artifactId,
            })
          }
        >
          <CopyPlusIcon /> Mirror {spurSegment.from.current?.version}
        </Button>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Legend                                                                      */
/* -------------------------------------------------------------------------- */

function Legend() {
  const item = "inline-flex items-center gap-1.5"
  return (
    <ul
      aria-label="Legend"
      className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-2xs text-muted-foreground"
    >
      <li className={item}>
        <span className="size-3 rounded-full border-2 border-foreground/70 bg-card" />
        Running version
      </li>
      <li className={item}>
        <TrackLine look="travelled" className="w-6" /> Same build on both sides
      </li>
      <li className={item}>
        <TrackLine look="waiting" className="w-6" /> Ahead, can be promoted
      </li>
      <li className={item}>
        <TrackLine look="flow" className="w-6" /> Rolling out
      </li>
      <li className={item}>
        <TrackLine look="gate" className="w-6" /> Waiting on approval
      </li>
      <li className={item}>
        <span
          className={cn(
            "size-3.5 rounded-[3px] border",
            columnTint(true, false)
          )}
        />
        Locked
      </li>
      <li className={item}>
        <span
          className={cn(
            "size-3.5 rounded-[3px] border",
            columnTint(false, true)
          )}
        />
        Deploy freeze
      </li>
    </ul>
  )
}
