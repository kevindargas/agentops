"use client"

import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts"

import {
  CHART_HEIGHT,
  CHART_MARGIN,
  Y_AXIS_WIDTH,
  axisTick,
  gradientId,
  gridStroke,
  lineCursor,
} from "@/components/charts/chart-primitives"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import type { CoverageTrend } from "@/lib/data/cicd"

/**
 * One repository's default-branch line coverage against its threshold. The
 * y-axis is zoomed to the band around the two so a one-point move is visible;
 * the threshold is a labelled reference line rather than a second series, so
 * there is one measure on one axis. Specific to Test Insights, hence local.
 */
export function CoverageChart({
  trend,
  height = CHART_HEIGHT.md,
}: {
  trend: CoverageTrend
  height?: number
}) {
  const below = trend.currentPct < trend.thresholdPct
  const color = below ? "var(--destructive)" : "var(--chart-1)"
  const config = {
    pct: { label: "Line coverage", color },
  } satisfies ChartConfig
  const values = trend.points.map((p) => p.pct)
  const lo = Math.floor(Math.min(trend.thresholdPct, ...values) - 2)
  const hi = Math.min(
    100,
    Math.ceil(Math.max(trend.thresholdPct, ...values) + 2)
  )
  const last = trend.points[trend.points.length - 1]
  const id = gradientId("coverage", trend.repoId)

  return (
    <ChartContainer
      config={config}
      className="aspect-auto w-full"
      style={{ height }}
    >
      <AreaChart accessibilityLayer data={trend.points} margin={CHART_MARGIN}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-pct)" stopOpacity={0.2} />
            <stop
              offset="100%"
              stopColor="var(--color-pct)"
              stopOpacity={0.01}
            />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={gridStroke} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          minTickGap={36}
          tick={axisTick}
        />
        <YAxis
          domain={[lo, hi]}
          tickLine={false}
          axisLine={false}
          width={Y_AXIS_WIDTH + 6}
          tickMargin={6}
          allowDecimals={false}
          tick={axisTick}
          tickFormatter={(v: number) => `${v}%`}
        />
        <ChartTooltip
          cursor={lineCursor}
          content={
            <ChartTooltipContent
              indicator="line"
              formatter={(value) => (
                <>
                  <span
                    className="h-full w-0.5 shrink-0 rounded-full"
                    style={{ background: color }}
                  />
                  <span className="flex-1 text-muted-foreground">
                    Line coverage
                  </span>
                  <span className="font-medium text-foreground tabular-nums">
                    {Number(value).toFixed(1)}%
                    <span className="ml-1.5 font-normal text-muted-foreground">
                      {Number(value) >= trend.thresholdPct ? "+" : ""}
                      {(Number(value) - trend.thresholdPct).toFixed(1)} pt vs
                      threshold
                    </span>
                  </span>
                </>
              )}
            />
          }
        />
        <ReferenceLine
          y={trend.thresholdPct}
          stroke="var(--foreground)"
          strokeOpacity={0.55}
          strokeDasharray="4 4"
          strokeWidth={1}
          label={{
            value: `Threshold ${trend.thresholdPct}%`,
            position: "insideBottomLeft",
            fill: "var(--muted-foreground)",
            fontSize: 11,
            offset: 6,
          }}
        />
        <Area
          dataKey="pct"
          type="monotone"
          stroke="var(--color-pct)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          fill={`url(#${id})`}
          isAnimationActive={false}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
        />
        <ReferenceDot
          x={last.label}
          y={last.pct}
          r={4}
          fill="var(--color-pct)"
          stroke="var(--card)"
          strokeWidth={2}
        />
      </AreaChart>
    </ChartContainer>
  )
}
