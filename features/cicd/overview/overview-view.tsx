"use client"

import * as React from "react"
import { HistoryIcon } from "lucide-react"

import {
  artifactStore,
  deploymentStore,
  environmentStore,
  flakyTestStore,
  freezeWindowStore,
  gateStore,
  pipelineStore,
  repoStore,
  runnerPoolStore,
  runnerStore,
  runStore,
  secretStore,
} from "@/features/cicd/store"
import {
  CICD_HISTORY_DAYS,
  doraMetrics,
  isRunActive,
  runJobs,
  type PipelineRun,
} from "@/lib/data/cicd"

import { DeliveryTrends } from "./delivery-trends"
import { DeploymentLanes } from "./deployment-lanes"
import { DoraTiles } from "./dora-tiles"
import { InFlightPanel } from "./in-flight"
import { NeedsAttention } from "./needs-attention"
import { useOverviewPeriod } from "./period-toggle"
import { PipelineWall } from "./pipeline-wall"
import { attentionItems, pipelineTiles } from "./selectors"
import { BuildCostCard, FlakyTestsCard, RunnerSaturationCard } from "./teasers"

/**
 * Changes when a run starts, finishes, changes status or collects an
 * approval; stays the same while its jobs tick forward.
 */
function runsSignature(runs: PipelineRun[]) {
  const active = runs
    .filter(isRunActive)
    .map((r) => {
      const approvals = runJobs(r).reduce((n, j) => n + j.approvals.length, 0)
      return `${r.id}:${r.status}:${approvals}`
    })
    .join(",")
  return `${runs.length}|${active}`
}

/** Also changes when a job of an active run changes status (queue depth). */
function jobsSignature(runs: PipelineRun[]) {
  const active = runs
    .filter(isRunActive)
    .map(
      (r) =>
        `${r.id}:${runJobs(r)
          .map((j) => j.status[0])
          .join("")}`
    )
    .join(",")
  return `${runs.length}|${active}`
}

const statusSignature = (rows: { id: string; status: string }[]) =>
  rows.map((r) => `${r.id}:${r.status}`).join(",")

/**
 * A store list as of its last structural change. The engine rewrites running
 * runs, in-progress deployments and busy runners every second; charts, stats
 * and the attention list only need to recompute when something changes
 * state, so they read the settled list and skip the ticks in between.
 */
function useSettled<T>(rows: T[], signatureOf: (rows: T[]) => string) {
  const signature = signatureOf(rows)
  const [settled, setSettled] = React.useState({ signature, rows })
  if (settled.signature !== signature) setSettled({ signature, rows })
  return settled.signature === signature ? settled.rows : rows
}

function SectionHeading({
  title,
  description,
}: {
  title: string
  description?: string
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <h2 className="font-heading text-base font-medium">{title}</h2>
      {description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
    </div>
  )
}

// Everything except the in-flight list is memoised on settled data, so an
// engine tick re-renders the live rows and nothing else.
const Dora = React.memo(DoraTiles)
const Attention = React.memo(NeedsAttention)
const Trends = React.memo(DeliveryTrends)
const Lanes = React.memo(DeploymentLanes)
const Wall = React.memo(PipelineWall)
const CostCard = React.memo(BuildCostCard)
const FlakyCard = React.memo(FlakyTestsCard)
const RunnersCard = React.memo(RunnerSaturationCard)

/**
 * `/cicd`: the delivery command center. Reading order: how well we ship
 * (DORA), what is moving and what needs a person right now, then where runs
 * fail and where the time goes, deployments per environment, every pipeline
 * worst first, and spend, flaky tests and runner capacity.
 */
export function OverviewView() {
  const period = useOverviewPeriod()
  const runs = runStore.use()
  const deployments = useSettled(deploymentStore.use(), statusSignature)
  const environments = environmentStore.use()
  const runners = useSettled(runnerStore.use(), statusSignature)
  const pipelines = pipelineStore.use()
  const repositories = repoStore.use()
  const artifacts = artifactStore.use()
  const pools = runnerPoolStore.use()
  const flakyTests = flakyTestStore.use()
  const gates = gateStore.use()
  const secrets = secretStore.use()
  const freezeWindows = freezeWindowStore.use()

  const settledRuns = useSettled(runs, runsSignature)
  const queueRuns = useSettled(runs, jobsSignature)

  const dora = React.useMemo(
    () =>
      doraMetrics(
        deployments,
        settledRuns,
        artifacts,
        environments,
        period.days
      ),
    [deployments, settledRuns, artifacts, environments, period.days]
  )
  const attention = React.useMemo(
    () =>
      attentionItems({
        runs: settledRuns,
        deployments,
        environments,
        pipelines,
        repositories,
        artifacts,
        secrets,
        gates,
        freezeWindows,
        flakyTests,
        runners,
        pools,
        days: period.runDays,
      }),
    [
      settledRuns,
      deployments,
      environments,
      pipelines,
      repositories,
      artifacts,
      secrets,
      gates,
      freezeWindows,
      flakyTests,
      runners,
      pools,
      period.runDays,
    ]
  )
  const tiles = React.useMemo(
    () => pipelineTiles(pipelines, settledRuns, period.runDays),
    [pipelines, settledRuns, period.runDays]
  )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <SectionHeading
          title="Delivery performance"
          description={`The four DORA keys for production, ${period.long.toLowerCase()}`}
        />
        <Dora metrics={dora.metrics} daily={dora.daily} period={period} />
      </div>

      <div className="grid items-stretch gap-4 xl:grid-cols-[1.5fr_1fr]">
        <InFlightPanel
          runs={runs}
          pipelines={pipelines}
          repositories={repositories}
          environments={environments}
          freezeWindows={freezeWindows}
          className="h-full min-w-0"
        />
        <Attention items={attention} className="h-full min-w-0" />
      </div>

      <div className="flex flex-col gap-3">
        <SectionHeading
          title="Throughput and reliability"
          description="How much runs, how often it passes and where the time goes"
        />
        {period.clamped && (
          <p className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <HistoryIcon className="mt-px size-3.5 shrink-0" />
            <span>
              Run and deployment records are retained for {CICD_HISTORY_DAYS}{" "}
              days, so everything below this line covers the last{" "}
              {period.runDays} days. The DORA keys above use the full{" "}
              {period.days}.
            </span>
          </p>
        )}
        <Trends runs={settledRuns} period={period} />
      </div>

      <Lanes
        deployments={deployments}
        environments={environments}
        repositories={repositories}
        freezeWindows={freezeWindows}
        period={period}
      />

      <Wall tiles={tiles} period={period} />

      <div className="flex flex-col gap-3">
        <SectionHeading
          title="Spend, tests and capacity"
          description="What the fleet costs, which tests waste it and how full the runners are"
        />
        <div className="grid gap-4 lg:grid-cols-3">
          <CostCard runs={settledRuns} pipelines={pipelines} period={period} />
          <FlakyCard tests={flakyTests} />
          <RunnersCard pools={pools} runners={runners} runs={queueRuns} />
        </div>
      </div>
    </div>
  )
}
