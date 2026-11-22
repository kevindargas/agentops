"use client"

import { useUrlParam } from "../use-url-state"
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRightIcon,
  CirclePauseIcon,
  FileCode2Icon,
  FolderGit2Icon,
  HistoryIcon,
  PauseIcon,
  PlayIcon,
  ScrollTextIcon,
  StepForwardIcon,
  UserIcon,
} from "lucide-react"
import { toast } from "sonner"

import { MetaItem, RecordHeader } from "@/components/record/record-header"
import { RecordNotFound } from "@/components/record/record-not-found"
import { CountPill } from "@/components/shared/count-pill"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  isRunActive,
  pipelineStats,
  type Pipeline,
  type PipelineStageDef,
} from "@/lib/data/cicd"
import { auditHref } from "@/features/agentops/audit/audit-store"
import {
  KindBadge,
  LiveDot,
  ProviderIcon,
  RunStatusBadge,
  TimeAgo,
} from "../kit"
import { pipelineStore, repoStore, runStore } from "../store"
import { resumePipeline } from "./actions"
import { PausePipelineDialog } from "./pause-dialog"
import { ConfigTab } from "./record/config-tab"
import { OverviewTab } from "./record/overview-tab"
import { RunsTab } from "./record/runs-tab"
import { SettingsTab } from "./record/settings-tab"
import { TriggersTab } from "./record/triggers-tab"
import { VariablesTab } from "./record/variables-tab"
import { pipelineTabs, type PipelineTab } from "./reserved"
import { RunPipelineDialog } from "./run-pipeline-dialog"
import { defaultBranchRun, ownRuns } from "./selectors"
import { PipelineRecordSkeleton } from "./skeletons"

const tabLabels: Record<PipelineTab, string> = {
  overview: "Overview",
  runs: "Runs",
  config: "Configuration",
  triggers: "Triggers",
  variables: "Variables",
  settings: "Settings",
}

const isPipelineTab = (value: string | null): value is PipelineTab =>
  pipelineTabs.includes(value as PipelineTab)

/**
 * Pipeline record. The definition is read from the client store, so a
 * pipeline paused, edited or created in this session shows its current state;
 * `initial` only covers the first server render.
 */
export function PipelineRecord({
  id,
  initial,
}: {
  id: string
  /** Seeded pipeline for the first server render. */
  initial?: Pipeline
}) {
  const hydrated = pipelineStore.useHydrated()
  const stored = pipelineStore.use().find((p) => p.id === id)
  const pipeline = stored ?? (hydrated ? undefined : initial)
  if (!pipeline) {
    // A pipeline created in this session exists only on the client.
    if (!hydrated) return <PipelineRecordSkeleton />
    return (
      <RecordNotFound
        number={id}
        backHref="/cicd/pipelines"
        backLabel="Pipelines"
        description="This pipeline does not exist in this session. It may have been deleted, or the page was reloaded after it was created."
      />
    )
  }
  return <PipelineRecordBody pipeline={pipeline} />
}

function PipelineRecordBody({ pipeline }: { pipeline: Pipeline }) {
  const router = useRouter()
  const repo = repoStore.use().find((r) => r.id === pipeline.repoId)
  const allRuns = runStore.use()
  const runs = React.useMemo(
    () => ownRuns(pipeline.id, allRuns),
    [pipeline.id, allRuns]
  )
  const stats = React.useMemo(
    () => pipelineStats(pipeline, allRuns),
    [pipeline, allRuns]
  )
  const [tabParam, setTab] = useUrlParam("tab")
  const tab: PipelineTab = isPipelineTab(tabParam) ? tabParam : "overview"

  const [running, setRunning] = React.useState(false)
  const [pausing, setPausing] = React.useState(false)
  /** Unsaved edits of the Configuration tab; kept here so tabs can change. */
  const [draftStages, setDraftStages] = React.useState<
    PipelineStageDef[] | null
  >(null)

  const branch = repo?.defaultBranch ?? "main"
  const branchRun = defaultBranchRun(pipeline, repo, allRuns)
  const active = runs.filter(isRunActive)

  const content: Record<PipelineTab, React.ReactNode> = {
    overview: (
      <OverviewTab
        pipeline={pipeline}
        repo={repo}
        runs={runs}
        stats={stats}
        onTab={setTab}
        onRun={() => setRunning(true)}
      />
    ),
    runs: (
      <RunsTab pipeline={pipeline} runs={runs} onRun={() => setRunning(true)} />
    ),
    config: (
      <ConfigTab
        pipeline={pipeline}
        repo={repo}
        draft={draftStages}
        onDraft={setDraftStages}
      />
    ),
    triggers: <TriggersTab pipeline={pipeline} repo={repo} runs={runs} />,
    variables: <VariablesTab pipeline={pipeline} />,
    settings: (
      <SettingsTab
        pipeline={pipeline}
        runs={runs}
        onPause={() => setPausing(true)}
        onDeleted={() => router.push("/cicd/pipelines")}
      />
    ),
  }
  const counts: Partial<Record<PipelineTab, number>> = {
    runs: runs.length,
    triggers: pipeline.triggers.length,
    variables: pipeline.variables.length,
  }

  return (
    <>
      <RecordHeader
        number={pipeline.id}
        title={pipeline.name}
        description={pipeline.description}
        backHref="/cicd/pipelines"
        backLabel="Pipelines"
        badges={
          <>
            <KindBadge kind={pipeline.kind} size="sm" />
            <StateBadge state={stats.health} size="sm" />
            {branchRun && (
              <Link
                href={`/cicd/runs/${branchRun.id}`}
                className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                title={`Last finished run on ${branch}: #${branchRun.number}`}
              >
                <RunStatusBadge
                  status={branchRun.status}
                  size="sm"
                  label={`${branch} · ${branchRun.status}`}
                />
              </Link>
            )}
            {active.length > 0 && (
              <LiveDot label={`${active.length} in flight`} className="ml-1" />
            )}
          </>
        }
        actions={
          <>
            {pipeline.enabled ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPausing(true)}
              >
                <PauseIcon /> Pause
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => resumePipeline(pipeline)}
              >
                <StepForwardIcon /> Resume
              </Button>
            )}
            <Button
              size="sm"
              disabled={!pipeline.enabled}
              title={
                pipeline.enabled
                  ? undefined
                  : "Resume the pipeline to start a run"
              }
              onClick={() => setRunning(true)}
            >
              <PlayIcon /> Run pipeline
            </Button>
          </>
        }
        overflow={[
          {
            label: "Copy config path",
            icon: <FileCode2Icon />,
            message: `${pipeline.file} copied`,
            onSelect: () => {
              void navigator.clipboard
                .writeText(pipeline.file)
                .catch(() => toast.error("Clipboard is not available"))
            },
          },
          {
            label: "Audit trail",
            icon: <ScrollTextIcon />,
            href: auditHref("cicd", pipeline.name),
          },
          {
            label: "Branch protection",
            icon: <FolderGit2Icon />,
            href: `/cicd/controls?tab=branches&repo=${pipeline.repoId}`,
          },
        ]}
        meta={
          <>
            <MetaItem
              label="Repository"
              icon={
                repo ? (
                  <ProviderIcon provider={repo.provider} decorative />
                ) : undefined
              }
              href={`/cicd/controls?tab=branches&repo=${pipeline.repoId}`}
            >
              <span className="font-mono">
                {repo?.fullName ?? pipeline.repoId}
              </span>
            </MetaItem>
            <MetaItem label="Config" icon={<FileCode2Icon />}>
              <span className="font-mono">{pipeline.file}</span>
            </MetaItem>
            <MetaItem label="Owner" icon={<UserIcon />}>
              <UserChip userId={pipeline.ownerId} size="xs" />
            </MetaItem>
            {stats.lastRun ? (
              <MetaItem
                label="Last run"
                icon={<HistoryIcon />}
                href={`/cicd/runs/${stats.lastRun.id}`}
              >
                #{stats.lastRun.number} ·{" "}
                <TimeAgo iso={stats.lastRun.queuedAt} />
              </MetaItem>
            ) : (
              <MetaItem label="Last run" icon={<HistoryIcon />} tone="muted">
                Never
              </MetaItem>
            )}
          </>
        }
      />

      {!pipeline.enabled && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm">
          <CirclePauseIcon className="size-4 shrink-0 text-warning-text" />
          <p className="min-w-0 flex-1 basis-64">
            <span className="font-medium">Paused.</span>{" "}
            <span className="text-muted-foreground">
              {pipeline.pausedReason ?? "No reason was given."} Triggers do not
              start runs and manual runs are refused.
            </span>
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => resumePipeline(pipeline)}
          >
            Resume <ArrowRightIcon />
          </Button>
        </div>
      )}

      <Tabs
        value={tab}
        onValueChange={(next) =>
          setTab(next === "overview" ? null : String(next))
        }
        className="gap-4"
      >
        <div className="-mx-4 overflow-x-auto px-4 lg:-mx-6 lg:px-6">
          <TabsList
            variant="line"
            className="h-9 w-full min-w-max justify-start gap-0 border-b p-0"
          >
            {pipelineTabs.map((value) => (
              <TabsTrigger
                key={value}
                value={value}
                className="group/tab h-full flex-none rounded-none px-3 pb-2 text-sm after:bottom-0! after:h-0.5 data-active:font-medium"
              >
                {tabLabels[value]}
                {counts[value] !== undefined && (
                  <CountPill
                    count={counts[value]}
                    className="transition-colors group-data-active/tab:bg-foreground group-data-active/tab:text-background"
                  />
                )}
                {value === "config" && draftStages && (
                  <span
                    className="size-1.5 rounded-full bg-warning"
                    role="img"
                    aria-label="Unsaved changes"
                  />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {pipelineTabs.map((value) => (
          <TabsContent key={value} value={value}>
            {value === tab ? content[value] : null}
          </TabsContent>
        ))}
      </Tabs>

      <RunPipelineDialog
        pipelineId={running ? pipeline.id : null}
        onClose={() => setRunning(false)}
      />
      <PausePipelineDialog
        pipelineId={pausing ? pipeline.id : null}
        onClose={() => setPausing(false)}
      />
    </>
  )
}
