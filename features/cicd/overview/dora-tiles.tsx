"use client"

import { cn } from "cn"
import { InfoIcon } from "lucide-react"

import { Sparkline } from "@/components/charts/sparkline"
import { StatDelta } from "@/components/shared/stat-card"
import { Card } from "@/components/ui/card"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { DoraTierBadge, doraTierTone, toneFill } from "@/features/cicd/kit"
import {
  doraThresholds,
  type DoraDay,
  type DoraMetric,
  type DoraTier,
} from "@/lib/data/cicd"
import { formatDate } from "@/lib/format"

import type { OverviewPeriod } from "./period"
import { doraBandOrder, doraBandPosition, formatDoraValue } from "./selectors"

/** Trailing mean, so a daily count reads as a rate instead of a comb. */
function rolling(values: number[], window: number) {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1)
    return slice.reduce((s, v) => s + v, 0) / slice.length
  })
}

function sparkSeries(metric: DoraMetric, days: number) {
  const series =
    metric.key === "deploymentFrequency"
      ? rolling(metric.series, 7)
      : metric.series
  return series.slice(-days)
}

const sparkCaption: Record<DoraMetric["key"], string> = {
  deploymentFrequency: "7-day rolling average",
  leadTime: "Median per deploy day",
  changeFailureRate: "Trailing 7-day rate",
  timeToRestore: "Per incident, carried forward",
}

/**
 * Where the value sits on the DORA performance scale. Four equal bands, worst
 * to best; the marker is placed inside its band by the tier thresholds, so
 * "High, close to Elite" and "High, barely" read differently.
 */
function TierBand({ metric }: { metric: DoraMetric }) {
  const position = doraBandPosition(metric)
  const tone = doraTierTone(metric.tier)
  return (
    <div className="flex flex-col gap-1">
      <div
        role="img"
        aria-label={`${metric.label}: ${metric.tier} performance. ${doraThresholds[metric.key][metric.tier]}.`}
        className="relative"
      >
        <div className="flex gap-0.5">
          {doraBandOrder.map((tier) => (
            <Tooltip key={tier}>
              <TooltipTrigger
                render={
                  <span
                    className={cn(
                      "h-1.5 flex-1 rounded-full",
                      tier === metric.tier
                        ? cn(toneFill[tone], "opacity-30")
                        : "bg-muted-foreground/15"
                    )}
                  />
                }
              />
              <TooltipContent className="flex-col items-start gap-0 text-left">
                <span className="font-medium">{tier}</span>
                <span className="opacity-80">
                  {doraThresholds[metric.key][tier]}
                </span>
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card",
            toneFill[tone]
          )}
          style={{ left: `${position * 100}%` }}
        />
      </div>
      <div aria-hidden className="flex gap-0.5">
        {doraBandOrder.map((tier: DoraTier) => (
          <span
            key={tier}
            className={cn(
              "flex-1 text-center text-3xs leading-none",
              tier === metric.tier
                ? "font-semibold text-foreground"
                : "text-muted-foreground/70"
            )}
          >
            {tier}
          </span>
        ))}
      </div>
    </div>
  )
}

function DoraTile({
  metric,
  period,
}: {
  metric: DoraMetric
  period: OverviewPeriod
}) {
  const { value, unit } = formatDoraValue(metric.key, metric.value)
  const delta = metric.comparison.deltaPct
  const hasPrevious = period.days < 90 && delta !== null
  return (
    <Card size="sm" className="h-full gap-3">
      <div className="flex flex-col gap-1.5 px-(--card-spacing)">
        <div className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1 text-xs leading-4.5 font-medium text-muted-foreground">
            <span className="line-clamp-2">{metric.label}</span>
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={`About ${metric.label}`}
                    className="inline-flex shrink-0 rounded-full text-muted-foreground/60 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
                  />
                }
              >
                <InfoIcon className="size-3" />
              </TooltipTrigger>
              <TooltipContent className="flex-col items-start gap-0 text-left">
                <span>{metric.hint}</span>
                <span className="opacity-80">
                  {metric.tier}: {doraThresholds[metric.key][metric.tier]}
                </span>
              </TooltipContent>
            </Tooltip>
          </span>
          <DoraTierBadge tier={metric.tier} size="sm" />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
          <span className="flex items-baseline gap-1 text-2xl font-semibold num tracking-tight tabular-nums @[220px]/dora:text-3xl">
            {value}
            <span className="text-sm font-medium text-muted-foreground">
              {unit}
            </span>
          </span>
          {hasPrevious && (
            <StatDelta
              value={delta}
              upIsGood={!metric.lowerIsBetter}
              digits={Math.abs(delta) >= 100 ? 0 : 1}
              className="mb-1"
            />
          )}
        </div>
      </div>
      <div className="px-(--card-spacing) [&_svg]:overflow-visible">
        <Sparkline
          data={sparkSeries(metric, period.days)}
          color="var(--chart-1)"
          className="h-9 w-full"
        />
        <p className="mt-1 text-3xs text-muted-foreground/80">
          {sparkCaption[metric.key]}
          {hasPrevious && (
            <span className="hidden @[220px]/dora:inline">
              {" "}
              · vs previous {period.days} days
            </span>
          )}
        </p>
      </div>
      <div className="px-(--card-spacing)">
        <TierBand metric={metric} />
      </div>
    </Card>
  )
}

/**
 * The four DORA keys as first-class tiles: value, tier badge, position on the
 * tier band, trend and change against the previous window.
 */
export function DoraTiles({
  metrics,
  daily,
  period,
}: {
  metrics: DoraMetric[]
  daily: DoraDay[]
  period: OverviewPeriod
}) {
  const window = daily.slice(-period.days)
  const firstDerived = window.find((d) => d.derived)
  const backfilled = window.some((d) => !d.derived)
  const deployments = window.reduce((s, d) => s + d.deployments, 0)
  const failures = window.reduce((s, d) => s + d.failures, 0)
  return (
    <section
      aria-label="DORA delivery performance"
      className="flex flex-col gap-2"
    >
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.key} className="@container/dora min-w-0">
            <DoraTile metric={metric} period={period} />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        <span className="tabular-nums">
          {deployments} production deployment{deployments === 1 ? "" : "s"},{" "}
          {failures} failed or rolled back
        </span>{" "}
        over the {period.long.toLowerCase()}.
        {backfilled && firstDerived
          ? ` Days before ${formatDate(firstDerived.date)} are backfilled history, not derived from run records.`
          : ""}
      </p>
    </section>
  )
}
