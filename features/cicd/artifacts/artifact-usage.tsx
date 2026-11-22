"use client"

import Link from "next/link"
import { ServerOffIcon } from "lucide-react"

import { IncidentTrendChart } from "@/components/charts/incident-trend-chart"
import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { MetricTile } from "@/components/shared/metric-tile"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import {
  deploymentTime,
  type Artifact,
  type CicdDeployment,
  type CicdEnvironment,
} from "@/lib/data/cicd"
import { formatNumber } from "@/lib/format"
import { DeploymentStatusBadge, EnvChip, TimeAgo } from "@/features/cicd/kit"

import { pullsDaily } from "./selectors"

const pullSeries = [{ key: "pulls", label: "Pulls", color: "var(--chart-1)" }]

/**
 * Who uses this artifact: the environments running it now, every deployment
 * that shipped it, and how often the registry served it.
 */
export function ArtifactUsage({
  artifact,
  environments,
  deployments,
  frozenEnvIds,
}: {
  artifact: Artifact
  environments: CicdEnvironment[]
  deployments: CicdDeployment[]
  frozenEnvIds: Set<string>
}) {
  const own = deployments
    .filter((d) => d.artifactId === artifact.id)
    .sort((a, b) => deploymentTime(b).localeCompare(deploymentTime(a)))
  const running = artifact.deployedEnvIds
    .map((id) => environments.find((e) => e.id === id))
    .filter((e): e is CicdEnvironment => Boolean(e))
  const daily = pullsDaily(artifact)
  const peak = daily.reduce((m, d) => (d.pulls > m.pulls ? d : m), daily[0])

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <MetricTile
          label="Pulls · 30d"
          value={formatNumber(artifact.pulls30d)}
          hint={peak.pulls > 0 ? `Peak ${peak.pulls} on ${peak.label}` : "None"}
        />
        <MetricTile
          label="Running in"
          value={running.length}
          unit={running.length === 1 ? "environment" : "environments"}
          hint={
            running.some((e) => e.tier === "production")
              ? "Includes production"
              : "Not in production"
          }
        />
        <MetricTile
          className="col-span-2 sm:col-span-1"
          label="Deployments"
          value={own.length}
          hint={
            own[0] ? (
              <>
                Last <TimeAgo iso={deploymentTime(own[0])} />
              </>
            ) : (
              "Never deployed"
            )
          }
        />
      </div>

      <section className="flex flex-col gap-3">
        <Eyebrow as="h3">Running now</Eyebrow>
        {running.length === 0 ? (
          <EmptyState
            size="sm"
            icon={<ServerOffIcon />}
            title="Not running anywhere"
            description={
              artifact.quarantined
                ? "The artifact is quarantined, so no environment can take it."
                : "No environment's current deployment points at this digest."
            }
          />
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {running.map((env) => {
              const dep = own.find(
                (d) => d.envId === env.id && d.status === "Succeeded"
              )
              return (
                <li
                  key={env.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5"
                >
                  <Link
                    href={`/cicd/environments?env=${env.id}`}
                    className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <EnvChip
                      name={env.name}
                      tier={env.tier}
                      locked={Boolean(env.lock)}
                      frozen={frozenEnvIds.has(env.id)}
                    />
                  </Link>
                  <StateBadge state={env.health} size="sm" />
                  <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                    {dep && (
                      <>
                        <span className="hidden sm:inline">{dep.strategy}</span>
                        <UserChip userId={dep.deployedById} size="xs" />
                        <Link
                          href={`/cicd/environments?deployment=${dep.id}`}
                          className="underline-offset-4 hover:text-foreground hover:underline"
                        >
                          <TimeAgo iso={deploymentTime(dep)} />
                        </Link>
                      </>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <Eyebrow as="h3">Pulls per day</Eyebrow>
          <p className="text-xs text-muted-foreground">Last 30 days</p>
        </div>
        {artifact.pulls30d === 0 ? (
          <p className="rounded-lg border bg-muted/30 px-3 py-2.5 text-sm text-muted-foreground">
            Nothing has pulled this artifact yet.
          </p>
        ) : (
          <IncidentTrendChart
            data={daily}
            series={pullSeries}
            height={160}
            showLegend={false}
          />
        )}
      </section>

      {own.length > 0 && (
        <section className="flex flex-col gap-3">
          <Eyebrow as="h3">Deployment history</Eyebrow>
          <ul className="flex flex-col divide-y rounded-lg border">
            {own.slice(0, 8).map((d) => {
              const env = environments.find((e) => e.id === d.envId)
              return (
                <li key={d.id}>
                  <Link
                    href={`/cicd/environments?deployment=${d.id}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                  >
                    <span className="font-mono text-xs">{d.id}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {env?.name ?? d.envId}
                      {d.rollbackOf && " · rollback"}
                    </span>
                    <DeploymentStatusBadge status={d.status} size="sm" />
                    <TimeAgo
                      iso={deploymentTime(d)}
                      className="w-24 text-right text-xs text-muted-foreground"
                    />
                  </Link>
                </li>
              )
            })}
          </ul>
          {own.length > 8 && (
            <p className="text-xs text-muted-foreground">
              Showing the newest 8 of {own.length}.
            </p>
          )}
        </section>
      )}
    </div>
  )
}
