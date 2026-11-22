"use client"

import { setUrlParams, useUrlParam } from "../use-url-state"
import * as React from "react"
import {} from "lucide-react"

import { Sparkline } from "@/components/charts/sparkline"
import { Section } from "@/components/shared/page-header"
import { StatCard } from "@/components/shared/stat-card"
import { StatGrid } from "@/components/shared/stat-grid"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  poolCost24h,
  queuedJobsByPool,
  runnerSummary,
  runnersForPool,
} from "@/lib/data/cicd"
import { formatCost } from "@/lib/format"

import { LiveDot, formatSeconds } from "../kit"
import { runStore, runnerPoolStore, runnerStore } from "../store"
import { fleetMetaStore, fleetSeries, fleetWait } from "./fleet"
import { QueueChart, UtilizationHeatmap } from "./fleet-charts"
import { PoolSheet } from "./pool-sheet"
import { PoolsBoard } from "./pools-board"
import { RegisterRunnerDialog } from "./register-runner-dialog"
import { RemoveRunnerDialog } from "./runner-actions"
import { RunnerSheet } from "./runner-sheet"
import { RunnersTable } from "./runners-table"

const ALL = "all"

const showPool = (id: string) => setUrlParams({ pool: id, runner: null })
const showRunner = (id: string) => setUrlParams({ runner: id, pool: null })

/**
 * /cicd/runners: the build fleet. Reads the shared runner, pool and run
 * stores, so a run started anywhere in the module turns a cell busy here.
 * Deep links: `?pool=` opens the capacity and scaling sheet, `?runner=` the
 * runner sheet.
 */
export function RunnersView() {
  const runners = runnerStore.use()
  const pools = runnerPoolStore.use()
  const runs = runStore.use()
  const { paused } = fleetMetaStore.use()

  const [poolParam, setPoolParam] = useUrlParam("pool")
  const [runnerParam, setRunnerParam] = useUrlParam("runner")
  const [scope, setScope] = React.useState(ALL)
  const [registerFor, setRegisterFor] = React.useState<string | null>(null)
  const [removeId, setRemoveId] = React.useState<string | null>(null)

  const openPool = pools.find((p) => p.id === poolParam) ?? null
  const openRunner = runners.find((r) => r.id === runnerParam) ?? null
  const removing = runners.find((r) => r.id === removeId) ?? null

  const askRemove = setRemoveId

  const summary = runnerSummary(runners)
  const queued = queuedJobsByPool(runs)
  const queueNow = Object.values(queued).reduce((a, b) => a + b, 0)
  const deepest = Object.entries(queued).sort((a, b) => b[1] - a[1])[0]
  const wait = fleetWait(pools)
  const series = fleetSeries(pools)
  const avgUtilization = series.length
    ? Math.round(
        series.reduce((s, h) => s + h.utilizationPct, 0) / series.length
      )
    : 0
  const spend = pools.reduce((s, p) => s + poolCost24h(p), 0)
  const costliest = [...pools].sort(
    (a, b) => poolCost24h(b) - poolCost24h(a)
  )[0]
  const outOfRotation = summary.total - summary.online

  const scopePools = scope === ALL ? pools : pools.filter((p) => p.id === scope)
  const scopeLabel =
    scope === ALL ? "All pools" : (scopePools[0]?.name ?? "All pools")
  const scopeItems = [
    { value: ALL, label: "All pools" },
    ...pools.map((p) => ({ value: p.id, label: p.name })),
  ]

  const removingPool = pools.find((p) => p.id === removing?.poolId)
  const remainingOnline = removing
    ? runnerSummary(
        runnersForPool(removing.poolId, runners).filter(
          (r) => r.id !== removing.id
        )
      ).online
    : 0

  return (
    <>
      <StatGrid columns={6}>
        <StatCard
          label="Online"
          value={summary.online}
          unit={`/ ${summary.total}`}
          hint={
            outOfRotation
              ? `${summary.offline} offline · ${summary.provisioning} provisioning`
              : "Every runner is in rotation"
          }
        />
        <StatCard
          label="Busy now"
          value={summary.busy}
          hint={
            summary.busy ? (
              <LiveDot label={`${summary.utilizationPct}% of online runners`} />
            ) : (
              "Nothing running"
            )
          }
        />
        <StatCard
          label="Queued jobs"
          value={queueNow}
          hint={
            deepest && deepest[1] > 0
              ? `${deepest[1]} on ${pools.find((p) => p.id === deepest[0])?.name ?? deepest[0]}`
              : "No job is waiting for a runner"
          }
          className={queueNow >= 5 ? "ring-warning/40" : undefined}
        />
        <StatCard
          label="Queue wait · 24h"
          value={formatSeconds(wait.medianSec)}
          hint={`median · p95 ${formatSeconds(wait.p95Sec)}`}
        />
        <StatCard
          label="Utilization · 24h"
          value={avgUtilization}
          unit="%"
          sparkline={
            <Sparkline
              data={series.map((h) => h.utilizationPct)}
              domain={[0, 100]}
              className="h-8 w-full"
            />
          }
        />
        <StatCard
          label="Spend · 24h"
          value={formatCost(spend)}
          hint={
            costliest
              ? `${Math.round((poolCost24h(costliest) / Math.max(0.01, spend)) * 100)}% on ${costliest.name}`
              : undefined
          }
        />
      </StatGrid>

      <PoolsBoard
        pools={pools}
        runners={runners}
        runs={runs}
        paused={paused}
        onOpenPool={showPool}
        onOpenRunner={showRunner}
      />

      <Section
        title="Load"
        description="When jobs wait and when the fleet sits idle. The series is fleet telemetry, including workloads outside this workspace."
        actions={
          <Select
            items={scopeItems}
            value={scope}
            onValueChange={(v) => v && setScope(String(v))}
          >
            <SelectTrigger size="sm" aria-label="Pool" className="min-w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {scopeItems.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      >
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="min-w-0">
            <QueueChart pools={scopePools} scopeLabel={scopeLabel} />
          </div>
          <div className="min-w-0">
            <UtilizationHeatmap
              poolId={scope === ALL ? undefined : scope}
              scopeLabel={scopeLabel}
            />
          </div>
        </div>
      </Section>

      <RunnersTable
        runners={runners}
        pools={pools}
        onOpenRunner={showRunner}
        onRemove={askRemove}
        onRegister={() => setRegisterFor(ALL)}
      />

      <PoolSheet
        pool={openPool}
        members={openPool ? runnersForPool(openPool.id, runners) : []}
        runs={runs}
        paused={paused}
        onOpenChange={(o) => !o && setPoolParam(null)}
        onOpenRunner={showRunner}
        onRegister={(id) => setRegisterFor(id)}
      />
      <RunnerSheet
        runner={openRunner}
        pool={pools.find((p) => p.id === openRunner?.poolId)}
        onOpenChange={(o) => !o && setRunnerParam(null)}
        onOpenPool={showPool}
        onRemove={askRemove}
      />
      <RegisterRunnerDialog
        open={registerFor !== null}
        initialPoolId={
          registerFor === ALL ? undefined : (registerFor ?? undefined)
        }
        pools={pools}
        runners={runners}
        onOpenChange={(o) => !o && setRegisterFor(null)}
      />
      <RemoveRunnerDialog
        runner={removing}
        runs={runs}
        paused={paused}
        poolName={removingPool?.name ?? "the pool"}
        remaining={remainingOnline}
        onOpenChange={(o) => !o && setRemoveId(null)}
        onRemoved={(id) => {
          if (runnerParam === id) setRunnerParam(null)
        }}
      />
    </>
  )
}
