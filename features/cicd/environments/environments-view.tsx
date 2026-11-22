"use client"

import { setUrlParams, useUrlSearch } from "../use-url-state"
import * as React from "react"

import { CountPill } from "@/components/shared/count-pill"
import { StatCard } from "@/components/shared/stat-card"
import { StatGrid } from "@/components/shared/stat-grid"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatDuration } from "@/lib/format"

import { LiveDot } from "../kit"
import {
  artifactStore,
  deploymentStore,
  environmentStore,
  freezeWindowStore,
} from "../store"
import {
  EnvironmentActionsProvider,
  type DeployRequest,
  type EnvironmentActions,
  type RollbackRequest,
} from "./actions"
import { ApprovalsTab } from "./approvals-tab"
import { DeploySheet } from "./deploy-sheet"
import { DeploymentSheet } from "./deployment-sheet"
import { DeploymentsTab } from "./deployments-tab"
import { LockDialog, RollbackDialog } from "./dialogs"
import {
  EnvironmentSheet,
  isEnvironmentPanel,
  type EnvironmentPanel,
} from "./environment-sheet"
import { PromotionLanes } from "./promotion-lanes"
import { environmentStats, pendingApprovals, shortEnvName } from "./selectors"

const tabs = ["lanes", "deployments", "approvals"] as const
type EnvironmentsTab = (typeof tabs)[number]
const isTab = (v: unknown): v is EnvironmentsTab =>
  tabs.includes(v as EnvironmentsTab)

const deploymentStatuses = [
  "In progress",
  "Waiting approval",
  "Succeeded",
  "Failed",
  "Rolled back",
  "Canceled",
]

/**
 * /cicd/environments. Stat row, then three views of the same stores: the
 * promotion lanes, the deployment history and the approvals queue. Every
 * sheet is addressable: `?tab=`, `?env=` (+ `?panel=`), `?deployment=`, and
 * `?status=` preselects the Deployments status facet.
 */
export function EnvironmentsView() {
  const params = useUrlSearch()
  const tabParam = params.get("tab")
  const tab: EnvironmentsTab = isTab(tabParam) ? tabParam : "lanes"
  const envId = params.get("env")
  const panelParam = params.get("panel")
  const panel: EnvironmentPanel = isEnvironmentPanel(panelParam)
    ? panelParam
    : "history"
  const deploymentId = params.get("deployment")
  const statusParam = params.get("status")

  const deployments = deploymentStore.use()
  const envs = environmentStore.use()
  const artifacts = artifactStore.use()
  const freezes = freezeWindowStore.use()
  const stats = environmentStats(deployments, envs, artifacts, freezes)
  const pending = pendingApprovals(deployments)

  const [deploy, setDeploy] = React.useState<DeployRequest | null>(null)
  const [rollback, setRollback] = React.useState<RollbackRequest | null>(null)
  const [lockId, setLockId] = React.useState<string | null>(null)

  const actions: EnvironmentActions = {
    deploy: (request) => {
      // One sheet at a time: the deploy flow replaces an open detail sheet.
      setUrlParams({ env: null, panel: null, deployment: null })
      setDeploy(request)
    },
    rollback: setRollback,
    toggleLock: setLockId,
    openEnvironment: (id, nextPanel) =>
      setUrlParams({
        env: id,
        panel: nextPanel && nextPanel !== "history" ? nextPanel : null,
        deployment: null,
      }),
    openDeployment: (id) =>
      setUrlParams({ deployment: id, env: null, panel: null }),
  }

  const changeTab = (next: EnvironmentsTab) =>
    setUrlParams({ tab: next === "lanes" ? null : next, status: null })

  const weekDelta =
    stats.prev7d > 0
      ? Math.round(((stats.last7d - stats.prev7d) / stats.prev7d) * 100)
      : undefined
  const oldest = pending[0]

  return (
    <EnvironmentActionsProvider value={actions}>
      <StatGrid columns={5}>
        <StatCard
          label="Deployments · 7d"
          value={stats.last7d}
          delta={weekDelta}
          hint={`${stats.today} today · ${stats.inFlight} rolling out`}
        />
        <StatCard
          label="Success rate · 30d"
          value={stats.successRate30d === null ? "–" : stats.successRate30d}
          unit={stats.successRate30d === null ? undefined : "%"}
          hint={`${stats.failed30d} failed · ${stats.rolledBack30d} rolled back of ${stats.finished30d}`}
        />
        <StatCard
          label="Waiting approval"
          value={stats.waiting}
          href="/cicd/environments?tab=approvals"
          hint={
            <span className="truncate">
              {oldest
                ? `Oldest: ${oldest.version} to ${shortEnvName(envs.find((e) => e.id === oldest.envId) ?? { name: oldest.envId })}`
                : "Queue is clear"}
            </span>
          }
        />
        <StatCard
          label="Locked environments"
          value={stats.locked.length}
          unit={`/ ${envs.length}`}
          hint={
            <span className="truncate">
              {stats.locked.length
                ? `${stats.locked.map((e) => shortEnvName(e)).join(", ")}${stats.frozen.length ? ` · ${stats.frozen.length} frozen` : ""}`
                : stats.frozen.length
                  ? `${stats.frozen.length} in a deploy freeze`
                  : "All open for deployments"}
            </span>
          }
        />
        <StatCard
          label="Time to production"
          value={
            stats.timeToProdHours === null
              ? "–"
              : formatDuration(stats.timeToProdHours)
          }
          hint={`Median build to prod · ${stats.prodDeploys30d} deploys`}
        />
      </StatGrid>

      <Tabs
        value={tab}
        onValueChange={(v) => isTab(v) && changeTab(v)}
        className="gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <TabsList aria-label="Environments sections">
            <TabsTrigger value="lanes">Promotion lanes</TabsTrigger>
            <TabsTrigger value="deployments">
              Deployments
              <CountPill count={deployments.length} />
            </TabsTrigger>
            <TabsTrigger value="approvals">
              Approvals
              {pending.length > 0 && (
                <CountPill
                  count={pending.length}
                  tone="warning"
                  label="pending"
                />
              )}
            </TabsTrigger>
          </TabsList>
          {stats.inFlight > 0 && (
            <LiveDot
              label={`${stats.inFlight} rolling out`}
              className="tabular-nums"
            />
          )}
        </div>
        <TabsContent value="lanes">
          <PromotionLanes />
        </TabsContent>
        <TabsContent value="deployments">
          <DeploymentsTab
            key={statusParam ?? ""}
            initialFacets={
              statusParam && deploymentStatuses.includes(statusParam)
                ? { status: [statusParam] }
                : undefined
            }
          />
        </TabsContent>
        <TabsContent value="approvals">
          <ApprovalsTab />
        </TabsContent>
      </Tabs>

      <EnvironmentSheet
        envId={deploymentId ? null : envId}
        panel={panel}
        onPanelChange={(next) =>
          setUrlParams({ panel: next === "history" ? null : next })
        }
        onClose={() => setUrlParams({ env: null, panel: null })}
      />
      <DeploymentSheet
        deploymentId={deploymentId}
        onClose={() => setUrlParams({ deployment: null })}
      />
      <DeploySheet
        request={deploy}
        onClose={() => setDeploy(null)}
        onRequested={() => changeTab("approvals")}
      />
      <RollbackDialog request={rollback} onClose={() => setRollback(null)} />
      <LockDialog envId={lockId} onClose={() => setLockId(null)} />
    </EnvironmentActionsProvider>
  )
}
