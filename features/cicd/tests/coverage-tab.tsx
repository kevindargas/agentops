"use client"

import Link from "next/link"
import { cn } from "cn"
import { ArrowUpRightIcon } from "lucide-react"

import { ChartCard } from "@/components/charts/chart-card"
import { Sparkline } from "@/components/charts/sparkline"
import { StatDelta } from "@/components/shared/stat-card"
import { StateBadge } from "@/components/shared/status-badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  getRepository,
  getTestProfile,
  pipelinesForRepo,
  type CoverageTrend,
} from "@/lib/data/cicd"
import { MeterRing, ProviderIcon } from "@/features/cicd/kit"

import { CoverageChart } from "./coverage-chart"

const headroom = (t: CoverageTrend) => t.currentPct - t.thresholdPct

/**
 * Coverage tab: repositories ranked by headroom over their threshold (the one
 * closest to, or below, the line first), and the selected repository's trend
 * against that line. `?repo=` selects.
 */
export function CoverageTab({
  trends,
  selectedRepoId,
  onSelect,
}: {
  trends: CoverageTrend[]
  selectedRepoId: string | null
  onSelect: (repoId: string) => void
}) {
  const ranked = [...trends].sort((a, b) => headroom(a) - headroom(b))
  const selected = ranked.find((t) => t.repoId === selectedRepoId) ?? ranked[0]
  if (!selected) return null
  const repo = getRepository(selected.repoId)
  const below = headroom(selected) < 0
  const ciPipeline = pipelinesForRepo(selected.repoId).find((p) =>
    getTestProfile(p.id)
  )

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
      <ChartCard
        className="xl:order-2"
        title={
          <span className="flex min-w-0 items-center gap-2">
            {repo && <ProviderIcon provider={repo.provider} />}
            <span className="truncate font-mono text-sm">
              {repo?.fullName ?? selected.repoId}
            </span>
          </span>
        }
        description="Line coverage of the default branch, last 30 days"
        action={
          <StateBadge
            state={below ? "Below threshold" : "Above threshold"}
            tone={below ? "danger" : "success"}
          />
        }
        footer={
          <span className="flex w-full flex-wrap items-center justify-between gap-2">
            <span>
              {below
                ? `${Math.abs(headroom(selected)).toFixed(1)} points under the line. The coverage gate warns on every run until it recovers.`
                : `${headroom(selected).toFixed(1)} points of headroom before the coverage gate warns.`}
            </span>
            <span className="flex items-center gap-3">
              {ciPipeline && (
                <Link
                  href={`/cicd/pipelines/${ciPipeline.id}`}
                  className="inline-flex items-center gap-0.5 underline-offset-4 hover:text-foreground hover:underline"
                >
                  Pipeline <ArrowUpRightIcon className="size-3" />
                </Link>
              )}
              <Link
                href="/cicd/controls?gate=gate-coverage"
                className="inline-flex items-center gap-0.5 underline-offset-4 hover:text-foreground hover:underline"
              >
                Coverage gate <ArrowUpRightIcon className="size-3" />
              </Link>
            </span>
          </span>
        }
      >
        <div className="mb-4 flex items-center gap-4">
          <MeterRing
            value={selected.currentPct}
            target={selected.thresholdPct}
            tone={below ? "danger" : "success"}
            size={72}
            caption="now"
            label={`Line coverage ${selected.currentPct}% against a threshold of ${selected.thresholdPct}%`}
          >
            {selected.currentPct.toFixed(1)}
          </MeterRing>
          <dl className="grid grid-cols-3 gap-x-6 text-xs text-muted-foreground">
            <div>
              <dt>Threshold</dt>
              <dd className="text-base font-semibold text-foreground tabular-nums">
                {selected.thresholdPct}%
              </dd>
            </div>
            <div>
              <dt>30-day change</dt>
              <dd className="mt-0.5">
                <StatDelta value={selected.deltaPct} unit=" pt" />
              </dd>
            </div>
            <div>
              <dt>Headroom</dt>
              <dd
                className={cn(
                  "text-base font-semibold tabular-nums",
                  below ? "text-danger-text" : "text-foreground"
                )}
              >
                {headroom(selected) >= 0 ? "+" : ""}
                {headroom(selected).toFixed(1)} pt
              </dd>
            </div>
          </dl>
        </div>
        <CoverageChart trend={selected} />
      </ChartCard>

      <Card className="xl:order-1">
        <CardHeader>
          <CardTitle>Repositories</CardTitle>
          <CardDescription>
            Closest to the threshold first. Select one to see its trend.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-2">
          <ul className="flex flex-col">
            {ranked.map((t) => {
              const r = getRepository(t.repoId)
              const under = headroom(t) < 0
              const active = t.repoId === selected.repoId
              return (
                <li key={t.repoId}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelect(t.repoId)}
                    className={cn(
                      "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2.5 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 sm:grid-cols-[minmax(0,1fr)_5.5rem_4.5rem_4.25rem]",
                      active && "bg-muted"
                    )}
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {r && <ProviderIcon provider={r.provider} />}
                        <span className="truncate text-sm font-medium">
                          {r?.name ?? t.repoId}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "text-2xs tabular-nums",
                          under ? "text-danger-text" : "text-muted-foreground"
                        )}
                      >
                        {under
                          ? `${Math.abs(headroom(t)).toFixed(1)} pt below ${t.thresholdPct}%`
                          : `${headroom(t).toFixed(1)} pt above ${t.thresholdPct}%`}
                      </span>
                    </span>
                    <Sparkline
                      data={t.points.map((p) => p.pct)}
                      baseline={t.thresholdPct}
                      color={under ? "var(--destructive)" : "var(--chart-1)"}
                      className="hidden h-8 w-[5.5rem] sm:block"
                    />
                    <span className="text-right text-sm font-semibold tabular-nums">
                      {t.currentPct.toFixed(1)}%
                    </span>
                    <span className="hidden justify-self-end sm:block">
                      <StatDelta value={t.deltaPct} unit="" />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
