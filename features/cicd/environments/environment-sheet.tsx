"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  ExternalLinkIcon,
  HistoryIcon,
  KeyRoundIcon,
  LockIcon,
  LockOpenIcon,
  ScrollTextIcon,
  SnowflakeIcon,
  Undo2Icon,
  UploadCloudIcon,
} from "lucide-react"

import { CountPill } from "@/components/shared/count-pill"
import { EmptyState } from "@/components/shared/empty-state"
import { Eyebrow } from "@/components/shared/eyebrow"
import { RecordLink } from "@/components/shared/record-link"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  activeFreezeFor,
  currentDeploymentsByRepo,
  deploymentsForEnvironment,
  freezeStatus,
  secretHealth,
  type CicdDeployment,
  type CicdEnvironment,
} from "@/lib/data/cicd"
import { getGroup } from "@/lib/data/users"
import { formatDateTime } from "@/lib/format"
import { auditHref, auditStore } from "@/features/agentops/audit/audit-store"

import { engineNow } from "../engine"
import {
  DeploymentStatusIcon,
  DurationText,
  LiveDuration,
  MonoTag,
  TimeAgo,
  environmentTierLabel,
} from "../kit"
import {
  deploymentStore,
  environmentStore,
  freezeWindowStore,
  secretStore,
} from "../store"
import { useEnvironmentActions, useLatched } from "./actions"
import { ServiceName } from "./parts"
import { ProtectionEditor } from "./protection-editor"
import { repoName, rollbackTargets } from "./selectors"

export const environmentPanels = [
  "history",
  "protection",
  "secrets",
  "freezes",
  "activity",
] as const
export type EnvironmentPanel = (typeof environmentPanels)[number]

export function isEnvironmentPanel(v: unknown): v is EnvironmentPanel {
  return environmentPanels.includes(v as EnvironmentPanel)
}

/** Environment detail: what runs here, its history, rules, secrets, freezes. */
export function EnvironmentSheet({
  envId,
  panel,
  onPanelChange,
  onClose,
}: {
  envId: string | null
  panel: EnvironmentPanel
  onPanelChange: (panel: EnvironmentPanel) => void
  onClose: () => void
}) {
  const shownId = useLatched(envId)
  const env = environmentStore.use().find((e) => e.id === shownId)
  return (
    <Sheet open={Boolean(envId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        {env ? (
          <EnvironmentDetail
            key={env.id}
            env={env}
            panel={panel}
            onPanelChange={onPanelChange}
          />
        ) : (
          envId && (
            <>
              <SheetHeader className="border-b px-6 py-5">
                <SheetTitle>Environment not found</SheetTitle>
                <SheetDescription>
                  No environment has the id{" "}
                  <span className="font-mono">{envId}</span>.
                </SheetDescription>
              </SheetHeader>
              <SheetBody />
              <SheetFooterActions />
            </>
          )
        )}
      </SheetContent>
    </Sheet>
  )
}

function EnvironmentDetail({
  env,
  panel,
  onPanelChange,
}: {
  env: CicdEnvironment
  panel: EnvironmentPanel
  onPanelChange: (panel: EnvironmentPanel) => void
}) {
  const actions = useEnvironmentActions()
  const deployments = deploymentStore.use()
  const freezes = freezeWindowStore.use()
  const secrets = secretStore.use()
  const now = engineNow()
  const freeze = activeFreezeFor(env.id, freezes, now)
  const running = currentDeploymentsByRepo(env.id, deployments)
  const history = deploymentsForEnvironment(env.id, deployments)
  const windows = freezes.filter((w) => w.envIds.includes(env.id))
  const liveWindows = windows.filter((w) => freezeStatus(w, now) !== "Ended")
  const scoped = secrets.filter(
    (s) => s.scope === "Environment" && s.scopeTargetId === env.id
  )

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5 pr-12">
        <div className="flex flex-col gap-1">
          <Eyebrow as="span">
            {env.lane} lane · {environmentTierLabel(env.tier)}
          </Eyebrow>
          <SheetTitle className="text-lg">{env.name}</SheetTitle>
          <SheetDescription>{env.description}</SheetDescription>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <StateBadge state={env.health} />
          <span className="font-mono">{env.region}</span>
          <span className="font-mono">{env.cluster}</span>
          <a
            href={env.url}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-w-0 items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
          >
            <span className="truncate">{env.url.replace("https://", "")}</span>
            <ExternalLinkIcon className="size-3 shrink-0" />
          </a>
          <span>Owned by {getGroup(env.ownerGroupId)?.name ?? "nobody"}</span>
        </div>
      </SheetHeader>

      <SheetBody className="flex flex-col gap-5">
        {env.lock && (
          <div className="flex flex-col gap-2 rounded-lg border border-warning/35 bg-warning/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-warning-text">
                <LockIcon className="size-3.5" /> Locked for{" "}
                <LiveDuration since={env.lock.since} />
              </span>
              <UserChip userId={env.lock.lockedById} size="xs" />
            </div>
            <p className="text-xs">{env.lock.reason}</p>
          </div>
        )}
        {freeze && (
          <div className="flex flex-col gap-1.5 rounded-lg border border-info/25 bg-info/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-info-text">
                <SnowflakeIcon className="size-3.5" /> {freeze.name}
              </span>
              <span className="text-xs text-muted-foreground">
                until {formatDateTime(freeze.end)}
              </span>
            </div>
            <p className="text-xs">{freeze.reason}</p>
          </div>
        )}

        <section className="flex flex-col gap-2">
          <Eyebrow as="h3">Running here</Eyebrow>
          {running.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
              Nothing has been deployed to {env.name} yet.
            </p>
          ) : (
            <ul className="divide-y divide-border/70 rounded-lg border">
              {running.map((d) => {
                const canRollBack =
                  rollbackTargets(env.id, d.repoId, deployments).targets
                    .length > 0
                return (
                  <li
                    key={d.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
                  >
                    <ServiceName repoId={d.repoId} className="min-w-28" />
                    <button
                      type="button"
                      onClick={() => actions.openDeployment(d.id)}
                      className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      aria-label={`Open deployment ${d.id}`}
                    >
                      <MonoTag
                        value={d.version}
                        className="cursor-pointer hover:bg-muted/70"
                      />
                    </button>
                    <TimeAgo
                      iso={d.finishedAt ?? d.startedAt}
                      className="text-xs text-muted-foreground"
                    />
                    <span className="ml-auto flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          actions.deploy({
                            repoId: d.repoId,
                            targetEnvId: env.id,
                          })
                        }
                      >
                        <UploadCloudIcon /> Deploy
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        disabled={!canRollBack}
                        title={
                          canRollBack
                            ? undefined
                            : `No earlier successful deployment of ${repoName(d.repoId)} here`
                        }
                        onClick={() =>
                          actions.rollback({
                            envId: env.id,
                            repoId: d.repoId,
                          })
                        }
                      >
                        <Undo2Icon /> Roll back
                      </Button>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <Tabs
          value={panel}
          onValueChange={(v) => isEnvironmentPanel(v) && onPanelChange(v)}
          className="gap-4"
        >
          <TabsList
            aria-label="Environment sections"
            className="w-full justify-start"
          >
            <TabsTrigger value="history">
              History <CountPill count={history.length} />
            </TabsTrigger>
            <TabsTrigger value="protection">Protection</TabsTrigger>
            <TabsTrigger value="secrets">
              Secrets
              {scoped.length > 0 && <CountPill count={scoped.length} />}
            </TabsTrigger>
            <TabsTrigger value="freezes">
              Freezes
              {liveWindows.length > 0 && (
                <CountPill
                  count={liveWindows.length}
                  tone={freeze ? "info" : "muted"}
                />
              )}
            </TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
          <TabsContent value="history">
            <HistoryTimeline deployments={history} envName={env.name} />
          </TabsContent>
          <TabsContent value="protection">
            <ProtectionEditor env={env} />
          </TabsContent>
          <TabsContent value="secrets">
            <ScopedSecrets env={env} />
          </TabsContent>
          <TabsContent value="freezes">
            <FreezeList env={env} />
          </TabsContent>
          <TabsContent value="activity">
            <ActivityList env={env} />
          </TabsContent>
        </Tabs>
      </SheetBody>

      <SheetFooterActions
        cancelLabel="Close"
        tertiary={
          <Button variant="outline" onClick={() => actions.toggleLock(env.id)}>
            {env.lock ? (
              <>
                <LockOpenIcon /> Unlock
              </>
            ) : (
              <>
                <LockIcon /> Lock
              </>
            )}
          </Button>
        }
        secondary={
          <Button
            variant="outline"
            disabled={running.length === 0}
            onClick={() => actions.rollback({ envId: env.id })}
          >
            <Undo2Icon /> Roll back…
          </Button>
        }
      />
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* History                                                                     */
/* -------------------------------------------------------------------------- */

const HISTORY_PAGE = 12

function HistoryTimeline({
  deployments,
  envName,
}: {
  deployments: CicdDeployment[]
  envName: string
}) {
  const actions = useEnvironmentActions()
  const [all, setAll] = React.useState(false)
  if (!deployments.length)
    return (
      <EmptyState
        size="sm"
        title="No deployments yet"
        description={`Promote a build into ${envName} to start its history.`}
        icon={<HistoryIcon />}
      />
    )
  const shown = all ? deployments : deployments.slice(0, HISTORY_PAGE)
  return (
    <div className="flex flex-col gap-3">
      <ol className="relative flex flex-col">
        <span
          aria-hidden
          className="absolute top-4 bottom-4 left-[7px] w-0.5 rounded-full bg-border"
        />
        {shown.map((d) => (
          <li key={d.id} className="relative">
            <button
              type="button"
              onClick={() => actions.openDeployment(d.id)}
              className="flex w-full items-start gap-3 rounded-lg py-2 pr-2 text-left outline-none hover:bg-muted/40 focus-visible:bg-muted/40"
            >
              <span className="relative z-10 mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-popover">
                <DeploymentStatusIcon status={d.status} className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <MonoTag value={d.version} />
                  <span className="text-sm font-medium">
                    {repoName(d.repoId)}
                  </span>
                  {d.rollbackOf && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Undo2Icon className="size-3" /> rollback
                    </span>
                  )}
                  <TimeAgo
                    iso={d.finishedAt ?? d.startedAt}
                    className="ml-auto text-xs text-muted-foreground"
                  />
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span
                    className={cn(
                      (d.status === "Failed" || d.status === "Rolled back") &&
                        "text-danger-text",
                      d.status === "Waiting approval" && "text-warning-text",
                      d.status === "In progress" && "text-brand"
                    )}
                  >
                    {d.status}
                    {d.status === "In progress" && ` ${d.progressPct}%`}
                  </span>
                  <span aria-hidden>·</span>
                  <span>{d.strategy}</span>
                  {d.status !== "Waiting approval" &&
                    d.status !== "Canceled" && (
                      <>
                        <span aria-hidden>·</span>
                        <DurationText seconds={d.durationSec} />
                      </>
                    )}
                  <span aria-hidden>·</span>
                  <UserChip userId={d.deployedById} size="xs" />
                  {d.runId && (
                    <span className="font-mono text-2xs">{d.runId}</span>
                  )}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {deployments.length > HISTORY_PAGE && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setAll((v) => !v)}
        >
          {all ? "Show fewer" : `Show all ${deployments.length} deployments`}
        </Button>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Secrets                                                                     */
/* -------------------------------------------------------------------------- */

function ScopedSecrets({ env }: { env: CicdEnvironment }) {
  const secrets = secretStore.use()
  const now = engineNow()
  const scoped = secrets.filter(
    (s) => s.scope === "Environment" && s.scopeTargetId === env.id
  )
  const isProtected =
    env.protection.requiredApprovals > 0 ||
    env.protection.allowedBranches.length > 0
  const inherited = secrets.filter(
    (s) => s.scope === "Organization" && (!s.protected || isProtected)
  )
  const row = (s: (typeof secrets)[number]) => {
    const health = secretHealth(s, now)
    return (
      <li
        key={s.id}
        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
      >
        <Link
          href={`/cicd/controls?tab=secrets&secret=${s.id}`}
          className="font-mono text-xs font-medium underline-offset-4 hover:underline"
        >
          {s.name}
        </Link>
        <span className="text-2xs tracking-wide text-muted-foreground uppercase">
          {s.kind}
        </span>
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
          {s.kind === "variable" ? s.value : "••••••••"}
        </span>
        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          {s.kind === "secret" && (
            <>
              rotated <TimeAgo iso={s.lastRotated} />
            </>
          )}
          {health !== "Valid" && <StateBadge state={health} size="sm" />}
        </span>
      </li>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <Eyebrow as="h4">Scoped to {env.name}</Eyebrow>
        {scoped.length === 0 ? (
          <EmptyState
            size="sm"
            title="No environment secrets"
            description="This environment only sees organization and repository values."
            icon={<KeyRoundIcon />}
            action={
              <Button
                variant="outline"
                size="sm"
                render={<Link href="/cicd/controls?tab=secrets" />}
              >
                Manage secrets
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border/70 rounded-lg border">
            {scoped.map(row)}
          </ul>
        )}
      </section>
      {inherited.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <Eyebrow as="h4">Inherited from the organization</Eyebrow>
            {!isProtected && (
              <span className="text-2xs text-muted-foreground">
                Protected values are withheld from unprotected environments
              </span>
            )}
          </div>
          <ul className="divide-y divide-border/70 rounded-lg border">
            {inherited.map(row)}
          </ul>
        </section>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Freeze windows                                                              */
/* -------------------------------------------------------------------------- */

function FreezeList({ env }: { env: CicdEnvironment }) {
  const freezes = freezeWindowStore.use()
  const now = engineNow()
  const order = { Active: 0, Upcoming: 1, Ended: 2 }
  const windows = freezes
    .filter((w) => w.envIds.includes(env.id))
    .map((w) => ({ w, status: freezeStatus(w, now) }))
    .sort(
      (a, b) =>
        order[a.status] - order[b.status] || a.w.start.localeCompare(b.w.start)
    )
  if (!windows.length)
    return (
      <EmptyState
        size="sm"
        title="No freeze windows"
        description={`${env.name} is not covered by any deploy freeze.`}
        icon={<SnowflakeIcon />}
        action={
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/cicd/controls?tab=freezes" />}
          >
            Manage freeze windows
          </Button>
        }
      />
    )
  return (
    <ul className="flex flex-col gap-2">
      {windows.map(({ w, status }) => (
        <li
          key={w.id}
          className={cn(
            "flex flex-col gap-1.5 rounded-lg border p-3",
            status === "Ended" && "opacity-70"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href={`/cicd/controls?tab=freezes&freeze=${w.id}`}
              className="text-sm font-medium underline-offset-4 hover:underline"
            >
              {w.name}
            </Link>
            <StateBadge state={status} size="sm" />
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatDateTime(w.start)} to {formatDateTime(w.end)}
          </p>
          <p className="text-xs">{w.reason}</p>
          {w.exceptions.length > 0 && (
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              Exceptions:
              {w.exceptions.map((x) =>
                x.changeNumber ? (
                  <RecordLink key={x.id} number={x.changeNumber} auto />
                ) : (
                  <RecordLink
                    key={x.id}
                    number={x.pipelineId ?? x.id}
                    auto={Boolean(x.pipelineId)}
                  />
                )
              )}
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

/* -------------------------------------------------------------------------- */
/* Activity                                                                    */
/* -------------------------------------------------------------------------- */

function ActivityList({ env }: { env: CicdEnvironment }) {
  const events = auditStore
    .use()
    .filter(
      (e) =>
        e.source === "cicd" &&
        (e.target.id === env.id || e.target.href.endsWith(`env=${env.id}`))
    )
    .slice(-15)
    .reverse()
  if (!events.length)
    return (
      <EmptyState
        size="sm"
        title="No recorded activity"
        description="Locks, promotions, rollbacks and rule changes on this environment are listed here."
        icon={<ScrollTextIcon />}
      />
    )
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-border/70 rounded-lg border">
        {events.map((e) => (
          <li key={e.id} className="flex flex-col gap-0.5 px-3 py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm">{e.summary}</span>
              <TimeAgo
                iso={e.at}
                className="shrink-0 text-xs text-muted-foreground"
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span>{e.actor.name}</span>
              <span aria-hidden>·</span>
              <span className="font-mono text-2xs">{e.action}</span>
            </div>
            {e.context.reason && (
              <p className="text-xs text-muted-foreground">
                “{e.context.reason}”
              </p>
            )}
          </li>
        ))}
      </ul>
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        render={<Link href={auditHref("cicd", env.name)} />}
      >
        <ScrollTextIcon /> Open in the audit log
      </Button>
    </div>
  )
}
