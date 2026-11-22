"use client"

import * as React from "react"
import { cn } from "cn"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts"

import { ChartCard } from "@/components/charts/chart-card"
import {
  Y_AXIS_WIDTH,
  axisTick,
  barCursor,
  gradientId,
  gridStroke,
  lineCursor,
} from "@/components/charts/chart-primitives"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { runnerHeatmap, runnerWeekdays, type RunnerPool } from "@/lib/data/cicd"
import { NOW } from "@/lib/data/seed"

import { formatSeconds } from "../kit"
import { fleetSeries } from "./fleet"

const margin = { top: 8, right: 12, bottom: 0, left: 0 } as const

/**
 * Queue depth and wait time over the last 24 hours. Two measures with
 * different units, so two aligned panels on one time axis instead of a
 * dual-axis chart: jobs waiting on top, how long they waited underneath.
 */
export function QueueChart({
  pools,
  scopeLabel,
}: {
  /** The pools in scope: the whole fleet or one pool. */
  pools: RunnerPool[]
  scopeLabel: string
}) {
  const single = pools.length === 1
  const data = fleetSeries(pools)
  const peak = data.reduce((a, b) => (b.queueDepth > a.queueDepth ? b : a))
  const worst = data.reduce((a, b) => (b.worstWaitSec > a.worstWaitSec ? b : a))

  const depthConfig = {
    queueDepth: { label: "Jobs queued", color: "var(--chart-1)" },
  } satisfies ChartConfig
  const waitConfig = {
    waitSec: {
      label: single ? "Wait" : "Fleet average",
      color: "var(--chart-2)",
    },
    worstWaitSec: { label: "Slowest pool", color: "var(--chart-4)" },
  } satisfies ChartConfig

  const xAxis = (hide: boolean) => (
    <XAxis
      dataKey="label"
      hide={hide}
      tickLine={false}
      axisLine={false}
      tickMargin={8}
      interval={3}
      tick={axisTick}
    />
  )

  return (
    <ChartCard
      title="Queue depth and wait"
      description={`${scopeLabel} · hourly, last 24 hours (UTC)`}
      footer={
        peak.queueDepth > 0 ? (
          <span>
            Deepest queue at{" "}
            <span className="font-medium text-foreground tabular-nums">
              {peak.label}
            </span>{" "}
            with {peak.queueDepth} job{peak.queueDepth === 1 ? "" : "s"}{" "}
            waiting; the longest wait was{" "}
            <span className="font-medium text-foreground tabular-nums">
              {formatSeconds(worst.worstWaitSec)}
            </span>{" "}
            at {worst.label}
            {single ? "" : ` on ${worst.worstPool}`}.
          </span>
        ) : (
          "Nothing queued in the last 24 hours."
        )
      }
    >
      <p className="mb-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
        Jobs queued
      </p>
      <ChartContainer
        config={depthConfig}
        className="aspect-auto w-full"
        style={{ height: 96 }}
      >
        <BarChart
          accessibilityLayer
          data={data}
          margin={margin}
          barCategoryGap="22%"
          syncId="fleet-queue"
        >
          <CartesianGrid vertical={false} stroke={gridStroke} />
          {xAxis(true)}
          <YAxis
            tickLine={false}
            axisLine={false}
            width={Y_AXIS_WIDTH}
            tickMargin={6}
            allowDecimals={false}
            tickCount={3}
            tick={axisTick}
          />
          <ChartTooltip
            cursor={barCursor}
            content={
              <ChartTooltipContent
                labelFormatter={(v) => `${String(v)} UTC`}
                indicator="dot"
              />
            }
          />
          <Bar
            dataKey="queueDepth"
            fill="var(--color-queueDepth)"
            radius={[3, 3, 0, 0]}
            maxBarSize={18}
            minPointSize={1}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartContainer>

      <p className="mt-4 mb-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
        Wait time
      </p>
      <ChartContainer
        config={waitConfig}
        className="aspect-auto w-full"
        style={{ height: 150 }}
      >
        <AreaChart
          accessibilityLayer
          data={data}
          margin={margin}
          syncId="fleet-queue"
        >
          <defs>
            <linearGradient
              id={gradientId("fleet", "wait")}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop
                offset="0%"
                stopColor="var(--color-waitSec)"
                stopOpacity={0.22}
              />
              <stop
                offset="100%"
                stopColor="var(--color-waitSec)"
                stopOpacity={0.01}
              />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={gridStroke} />
          {xAxis(false)}
          <YAxis
            tickLine={false}
            axisLine={false}
            width={Y_AXIS_WIDTH}
            tickMargin={6}
            allowDecimals={false}
            tickCount={4}
            tick={axisTick}
            tickFormatter={(v: number) => `${v}s`}
          />
          <ChartTooltip
            cursor={lineCursor}
            content={
              <ChartTooltipContent
                indicator="line"
                labelFormatter={(v) => `${String(v)} UTC`}
                formatter={(value, name, item) => (
                  <>
                    <span
                      className="h-full w-0.5 shrink-0 rounded-full"
                      style={{ background: item.color }}
                    />
                    <span className="flex-1 text-muted-foreground">
                      {waitConfig[name as keyof typeof waitConfig]?.label ??
                        name}
                    </span>
                    <span className="font-medium text-foreground tabular-nums">
                      {formatSeconds(Number(value))}
                    </span>
                  </>
                )}
              />
            }
          />
          {!single && (
            <Area
              dataKey="worstWaitSec"
              type="monotone"
              stroke="var(--color-worstWaitSec)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              fill="none"
              dot={false}
              activeDot={{ r: 3, strokeWidth: 2, stroke: "var(--card)" }}
              isAnimationActive={false}
            />
          )}
          <Area
            dataKey="waitSec"
            type="monotone"
            stroke="var(--color-waitSec)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            fill={`url(#${gradientId("fleet", "wait")})`}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
            isAnimationActive={false}
          />
          {!single && (
            <ChartLegend
              verticalAlign="top"
              align="right"
              content={
                <ChartLegendContent className="justify-end pt-0 pb-2 text-xs text-muted-foreground" />
              }
            />
          )}
        </AreaChart>
      </ChartContainer>
    </ChartCard>
  )
}

/* -------------------------------------------------------------------------- */
/* Weekly heatmap                                                              */
/* -------------------------------------------------------------------------- */

const steps = [12, 28, 46, 66, 90]
const stepFor = (pct: number) =>
  pct < 20 ? 0 : pct < 40 ? 1 : pct < 60 ? 2 : pct < 80 ? 3 : 4
const stepStyle = (step: number): React.CSSProperties => ({
  background: `color-mix(in oklab, var(--chart-1) ${steps[step]}%, var(--muted))`,
})

const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`

/**
 * Utilization by weekday and hour, one hue from light to dark. The busiest
 * cell and the current hour are marked, and the readout names whatever cell
 * is under the pointer so the tint is never the only carrier of the value.
 */
export function UtilizationHeatmap({
  poolId,
  scopeLabel,
}: {
  poolId?: string
  scopeLabel: string
}) {
  const cells = React.useMemo(() => runnerHeatmap(poolId), [poolId])
  const [hover, setHover] = React.useState<number | null>(null)

  const peakIndex = cells.reduce(
    (best, c, i) => (c.utilizationPct > cells[best].utilizationPct ? i : best),
    0
  )
  const peak = cells[peakIndex]
  const nowDay = (NOW.getUTCDay() + 6) % 7
  const nowHour = NOW.getUTCHours()
  const quiet = cells.filter((c) => c.utilizationPct < 20).length
  const shown = hover !== null ? cells[hover] : peak

  return (
    <ChartCard
      title="Utilization through the week"
      description={`${scopeLabel} · share of online runners busy, by hour (UTC)`}
      footer={
        <span>
          Peak is{" "}
          <span className="font-medium text-foreground">
            {runnerWeekdays[peak.day]} {hourLabel(peak.hour)}
          </span>{" "}
          at {peak.utilizationPct}%. {quiet} of 168 hours run below 20%, mostly
          nights and the weekend: room to scale down.
        </span>
      }
    >
      <div className="flex items-center justify-between gap-3 pb-3 text-xs">
        <p className="text-muted-foreground tabular-nums" aria-live="polite">
          <span className="font-medium text-foreground">
            {runnerWeekdays[shown.day]} {hourLabel(shown.hour)}
          </span>{" "}
          · {shown.utilizationPct}% busy
          {hover === null && " · peak"}
        </p>
        <div
          className="flex items-center gap-1.5 text-2xs text-muted-foreground"
          aria-hidden
        >
          0%
          <span className="flex gap-0.5">
            {steps.map((_, i) => (
              <span
                key={i}
                className="h-2.5 w-4 rounded-[3px]"
                style={stepStyle(i)}
              />
            ))}
          </span>
          100%
        </div>
      </div>

      <div className="relative -mx-1 overflow-x-auto px-1 pb-1">
        <div
          role="img"
          aria-label={`Utilization heatmap for ${scopeLabel}. Peak ${runnerWeekdays[peak.day]} ${hourLabel(peak.hour)} at ${peak.utilizationPct} percent.`}
          className="grid min-w-[30rem] grid-cols-[2rem_repeat(24,minmax(0,1fr))] gap-[3px]"
          onMouseLeave={() => setHover(null)}
        >
          {runnerWeekdays.map((day, d) => (
            <React.Fragment key={day}>
              <span className="flex items-center text-2xs text-muted-foreground">
                {day}
              </span>
              {Array.from({ length: 24 }, (_, h) => {
                const i = d * 24 + h
                const c = cells[i]
                const isNow = d === nowDay && h === nowHour
                return (
                  <span
                    key={h}
                    title={`${day} ${hourLabel(h)} · ${c.utilizationPct}%`}
                    onMouseEnter={() => setHover(i)}
                    className={cn(
                      "h-7 rounded-[3px] outline-1 outline-offset-1 outline-transparent transition-[outline-color] hover:outline-foreground/60",
                      i === peakIndex && "outline-foreground/70",
                      isNow &&
                        "ring-2 ring-brand ring-offset-1 ring-offset-card"
                    )}
                    style={stepStyle(stepFor(c.utilizationPct))}
                  />
                )
              })}
            </React.Fragment>
          ))}
          <span />
          {Array.from({ length: 24 }, (_, h) => (
            <span
              key={h}
              className="pt-0.5 text-center text-3xs text-muted-foreground tabular-nums"
            >
              {h % 3 === 0 ? String(h).padStart(2, "0") : ""}
            </span>
          ))}
        </div>
      </div>

      <ul className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 text-xs text-muted-foreground">
        <li className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] outline-1 outline-offset-1 outline-foreground/70" />
          Busiest hour
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] ring-2 ring-brand ring-offset-1 ring-offset-card" />
          Now
        </li>
      </ul>
    </ChartCard>
  )
}
