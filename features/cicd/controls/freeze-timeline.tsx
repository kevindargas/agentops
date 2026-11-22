"use client"

import { DAY_MS } from "../kit/format"
import * as React from "react"
import { cn } from "cn"
import {
  CalendarOffIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  SnowflakeIcon,
} from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Section } from "@/components/shared/page-header"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  environmentLanes,
  freezeStatus,
  type CicdEnvironment,
  type CicdFreezeWindow,
  type FreezeStatus,
} from "@/lib/data/cicd"
import { NOW } from "@/lib/data/seed"
import { formatDateTime, formatDuration, formatUntil } from "@/lib/format"

import { useEngineNow } from "../engine"
import { EnvChip, environmentTierTone, toneFill } from "../kit"
import { environmentStore, freezeWindowStore } from "../store"
import { EndFreezeDialog, FreezeSheet } from "./freeze-sheet"

const startOfDay = (d: Date) =>
  Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
const shortDate = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })

const statusRank: Record<FreezeStatus, number> = {
  Active: 0,
  Upcoming: 1,
  Ended: 2,
}

const barClass: Record<FreezeStatus, string> = {
  Active:
    "border-warning/60 text-warning-text bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--color-warning)_34%,var(--card))_0_6px,color-mix(in_oklab,var(--color-warning)_16%,var(--card))_6px_12px)]",
  Upcoming:
    "border-info/45 bg-[color-mix(in_oklab,var(--color-info)_16%,var(--card))] text-info-text",
  Ended: "border-border bg-muted text-muted-foreground",
}

export function freezeRange(w: Pick<CicdFreezeWindow, "start" | "end">) {
  const hours =
    (new Date(w.end).getTime() - new Date(w.start).getTime()) / 3_600_000
  return `${formatDateTime(w.start)} to ${formatDateTime(w.end)} · ${formatDuration(Math.max(0, Math.round(hours)))}`
}

/**
 * Freeze windows on a timeline: a lane per environment, a bar per window.
 * The same store feeds the deployment pre-flight on Environments and the
 * engine, so a window drawn here is a window that holds deployments.
 */
export function FreezeTimeline({
  openId,
  onOpenChange,
}: {
  openId: string | null
  onOpenChange: (id: string | null) => void
}) {
  const windows = freezeWindowStore.use()
  const environments = environmentStore.use()
  const now = useEngineNow()
  const [weeks, setWeeks] = React.useState(5)
  const [offset, setOffset] = React.useState(0)
  const [creating, setCreating] = React.useState(false)
  const [endId, setEndId] = React.useState<string | null>(null)

  const from = startOfDay(NOW) - 3 * DAY_MS + offset * 7 * DAY_MS
  const days = weeks * 7
  const to = from + days * DAY_MS
  const pct = (ms: number) => ((ms - from) / (to - from)) * 100

  const ordered = [...windows].sort((a, b) => {
    const ra = statusRank[freezeStatus(a, now)]
    const rb = statusRank[freezeStatus(b, now)]
    if (ra !== rb) return ra - rb
    return ra === 2
      ? b.end.localeCompare(a.end)
      : a.start.localeCompare(b.start)
  })
  const active = ordered.filter((w) => freezeStatus(w, now) === "Active")
  const next = ordered.find((w) => freezeStatus(w, now) === "Upcoming")
  const open = windows.find((w) => w.id === openId) ?? null
  const ending = windows.find((w) => w.id === endId) ?? null

  const ticks = Array.from(
    { length: days },
    (_, i) => from + i * DAY_MS
  ).filter((ms) => new Date(ms).getUTCDay() === 1)
  const todayPct = pct(now.getTime())
  const lanes = environmentLanes(environments)
  const envName = (id: string) =>
    environments.find((e) => e.id === id)?.name ?? id

  const summary = active.length
    ? `${active.map((w) => `${w.name} holds ${w.envIds.map(envName).join(", ")} for another ${formatUntil(w.end, now).replace(/^in /, "")}`).join(". ")}.`
    : next
      ? `Nothing is frozen. Next: ${next.name} ${formatUntil(next.start, now)}.`
      : "Nothing is frozen and nothing is scheduled."

  return (
    <Section
      title="Freeze windows"
      count={windows.length}
      description={summary}
      className="min-w-0"
    >
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          value={[String(weeks)]}
          onValueChange={(v) => v[0] && setWeeks(Number(v[0]))}
          variant="outline"
          size="sm"
          aria-label="Range"
        >
          <ToggleGroupItem value="5">5 weeks</ToggleGroupItem>
          <ToggleGroupItem value="10">10 weeks</ToggleGroupItem>
        </ToggleGroup>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => setOffset((o) => o - 1)}
          aria-label="Earlier"
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => setOffset((o) => o + 1)}
          aria-label="Later"
        >
          <ChevronRightIcon />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOffset(0)}
          disabled={offset === 0}
        >
          Today
        </Button>
        <Button size="sm" onClick={() => setCreating(true)} className="ml-auto">
          <PlusIcon /> New window
        </Button>
      </div>
      <div className="relative overflow-x-auto rounded-xl border bg-card">
        <div
          className="grid min-w-[52rem] grid-cols-[11rem_minmax(0,1fr)]"
          role="group"
          aria-label={`Freeze windows from ${shortDate(from)} to ${shortDate(to - DAY_MS)}`}
        >
          {/* Date axis */}
          <div className="flex h-8 items-center border-b bg-muted/40 px-4 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
            Environment
          </div>
          <div className="relative h-8 border-b bg-muted/40">
            {ticks.map((ms) => (
              <span
                key={ms}
                className="absolute top-0 flex h-full items-center border-l border-border/70 pl-1.5 text-2xs text-muted-foreground tabular-nums"
                style={{ left: `${pct(ms)}%` }}
              >
                {shortDate(ms)}
              </span>
            ))}
          </div>

          {lanes.map((lane) => (
            <React.Fragment key={lane.lane}>
              <div className="col-span-2 border-b bg-muted/20 px-4 py-1">
                <span className="eyebrow">{lane.lane}</span>
              </div>
              {lane.environments.map((env) => (
                <EnvLane
                  key={env.id}
                  env={env}
                  windows={windows.filter((w) => w.envIds.includes(env.id))}
                  now={now}
                  from={from}
                  to={to}
                  pct={pct}
                  ticks={ticks}
                  todayPct={todayPct}
                  onOpen={onOpenChange}
                />
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>

      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {(["Active", "Upcoming", "Ended"] as FreezeStatus[]).map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn("h-2.5 w-5 rounded-[3px] border", barClass[s])}
            />
            {s}
          </li>
        ))}
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-0.5 rounded-full bg-brand" /> Now
        </li>
        <li>Times are UTC</li>
      </ul>

      {ordered.length === 0 ? (
        <EmptyState
          icon={<CalendarOffIcon />}
          title="No freeze windows"
          description="Deployments are never held by the calendar. Add a window to block production during a risky period."
          action={
            <Button size="sm" onClick={() => setCreating(true)}>
              <PlusIcon /> New window
            </Button>
          }
        />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {ordered.map((w) => {
            const status = freezeStatus(w, now)
            return (
              <li
                key={w.id}
                data-freeze={w.id}
                className="grid gap-x-4 gap-y-2 px-5 py-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] md:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <StateBadge
                      state={status}
                      size="sm"
                      pulse={status === "Active"}
                    />
                    <button
                      type="button"
                      onClick={() => onOpenChange(w.id)}
                      className="truncate rounded-xs text-sm font-medium underline decoration-transparent underline-offset-4 outline-none hover:decoration-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      {w.name}
                    </button>
                  </div>
                  <p className="truncate text-xs text-muted-foreground tabular-nums">
                    {freezeRange(w)}
                  </p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  {w.envIds.map((id) => {
                    const env = environments.find((e) => e.id === id)
                    return env ? (
                      <EnvChip
                        key={id}
                        name={env.name}
                        tier={env.tier}
                        size="sm"
                        frozen={status === "Active"}
                      />
                    ) : null
                  })}
                  {w.exceptions.length > 0 && (
                    <span className="text-xs text-muted-foreground">
                      · {w.exceptions.length} exception
                      {w.exceptions.length === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 md:justify-end">
                  <UserChip userId={w.createdById} size="xs" hideName />
                  {status === "Active" && (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => setEndId(w.id)}
                    >
                      End now
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => onOpenChange(w.id)}
                  >
                    {status === "Ended" ? "View" : "Edit"}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <FreezeSheet
        window={creating ? "new" : open}
        onOpenChange={(o) => {
          if (o) return
          setCreating(false)
          onOpenChange(null)
        }}
        onEnd={setEndId}
      />
      <EndFreezeDialog
        window={ending}
        onOpenChange={(o) => !o && setEndId(null)}
      />
    </Section>
  )
}

function EnvLane({
  env,
  windows,
  now,
  from,
  to,
  pct,
  ticks,
  todayPct,
  onOpen,
}: {
  env: CicdEnvironment
  windows: CicdFreezeWindow[]
  now: Date
  from: number
  to: number
  pct: (ms: number) => number
  ticks: number[]
  todayPct: number
  onOpen: (id: string) => void
}) {
  const visible = windows.filter(
    (w) => new Date(w.start).getTime() < to && new Date(w.end).getTime() > from
  )
  const frozen = windows.some((w) => freezeStatus(w, now) === "Active")
  return (
    <>
      <div className="flex min-w-0 items-center gap-2 border-b px-4 py-2 last:border-b-0">
        <span
          aria-hidden
          className={cn(
            "size-1.5 shrink-0 rounded-[2px]",
            toneFill[environmentTierTone(env.tier)]
          )}
        />
        <span className="truncate text-sm">
          {env.name.split(" · ")[1] ?? env.name}
        </span>
        {frozen && (
          <SnowflakeIcon
            aria-label="Frozen now"
            className="size-3 shrink-0 text-warning-text"
          />
        )}
      </div>
      <div className="relative h-10 border-b">
        {ticks.map((ms) => (
          <span
            key={ms}
            aria-hidden
            className="absolute inset-y-0 border-l border-border/50"
            style={{ left: `${pct(ms)}%` }}
          />
        ))}
        {todayPct >= 0 && todayPct <= 100 && (
          <span
            aria-hidden
            className="absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-brand"
            style={{ left: `${todayPct}%` }}
          />
        )}
        {visible.map((w) => {
          const status = freezeStatus(w, now)
          const left = Math.max(0, pct(new Date(w.start).getTime()))
          const right = Math.min(100, pct(new Date(w.end).getTime()))
          return (
            <Tooltip key={w.id}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => onOpen(w.id)}
                    aria-label={`${w.name} on ${env.name}: ${status}, ${freezeRange(w)}`}
                    className={cn(
                      "absolute inset-y-1.5 flex min-w-2 items-center overflow-hidden rounded-md border px-2 text-left text-2xs font-medium outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring/60 dark:hover:brightness-125",
                      barClass[status]
                    )}
                    style={{ left: `${left}%`, width: `${right - left}%` }}
                  />
                }
              >
                {right - left >= 9 && (
                  <span className="truncate">{w.name}</span>
                )}
              </TooltipTrigger>
              <TooltipContent className="max-w-64 flex-col items-start gap-0.5">
                <span className="font-medium">{w.name}</span>
                <span className="opacity-80">
                  {status} · {freezeRange(w)}
                </span>
                {w.exceptions.length > 0 && (
                  <span className="opacity-80">
                    {w.exceptions.length} exception
                    {w.exceptions.length === 1 ? "" : "s"}:{" "}
                    {w.exceptions
                      .map((x) => x.changeNumber ?? x.pipelineId)
                      .join(", ")}
                  </span>
                )}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </>
  )
}
