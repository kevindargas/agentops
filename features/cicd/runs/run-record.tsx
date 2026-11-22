"use client"

import { waitingGate } from "@/lib/data/cicd"
import * as React from "react"
import { useRouter } from "next/navigation"
import {
  FileCode2Icon,
  FlaskConicalIcon,
  GitCommitHorizontalIcon,
  LayoutListIcon,
  PackageIcon,
  RocketIcon,
  TerminalIcon,
} from "lucide-react"

import { RecordNotFound } from "@/components/record/record-not-found"
import { CountPill } from "@/components/shared/count-pill"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  getRunJob,
  isRunActive,
  runJobs,
  type PipelineRun,
} from "@/lib/data/cicd"

import { jobBlockedReason } from "../engine"
import { LiveDot, PipelineGraph } from "../kit"
import { deploymentStore, pipelineStore, runStore } from "../store"
import { JobPanel } from "./job-panel"
import {
  cancelRunWithToast,
  rerunWithToast,
  runHasPage,
  runLabel,
} from "./run-actions"
import { RunHeader } from "./run-header"
import { RunAttention, RunSummary } from "./run-summary"
import { adjacentRuns, defaultJobId, runAttempts } from "./selectors"
import { ArtifactsTab } from "./tabs/artifacts-tab"
import { ChangesTab } from "./tabs/changes-tab"
import { ConfigTab } from "./tabs/config-tab"
import { DeploymentTab } from "./tabs/deployment-tab"
import { TestsTab } from "./tabs/tests-tab"
import { useRunNav, type RunTabId } from "./use-run-nav"

/**
 * Run record. Resolves the run from the client run store (so runs started in
 * this session open, and in-flight runs keep moving) and falls back to the
 * seeded run from the server render.
 */
export function RunRecord({
  id,
  initial,
}: {
  id: string
  /** Seeded run for the first server render; session runs have none. */
  initial?: PipelineRun
}) {
  const router = useRouter()
  const runs = runStore.use()
  const pipelines = pipelineStore.use()
  const deployments = deploymentStore.use()
  const nav = useRunNav()
  const [confirmCancel, setConfirmCancel] = React.useState(false)

  const run = runs.find((r) => r.id === id) ?? initial
  if (!run)
    return <RecordNotFound number={id} backHref="/cicd/runs" backLabel="Runs" />

  const pipeline = pipelines.find((p) => p.id === run.pipelineId)
  const jobs = runJobs(run)
  const attempts = runAttempts(run, runs)
  const { newer, older } = adjacentRuns(run, runs)
  const gate = waitingGate(run)
  const selectedJobId =
    nav.job && jobs.some((j) => j.id === nav.job) ? nav.job : defaultJobId(run)
  const active = isRunActive(run)
  const running = jobs.filter((j) => j.status === "Running")
  const finished = jobs.filter(
    (j) => j.status === "Succeeded" || j.status === "Failed"
  ).length
  const ownDeployments = deployments.filter(
    (d) => d.runId === run.id || run.deploymentIds.includes(d.id)
  ).length
  const failedTests = run.tests?.failed ?? 0
  const artifactCount = run.artifactIds.length + (run.sourceArtifactId ? 1 : 0)

  function rerun(failedOnly: boolean) {
    if (!run) return
    const next = rerunWithToast(run, { failedOnly })
    // Follow the retry: the new attempt is what the engineer wants to watch.
    if (next && runHasPage(next.id)) router.push(`/cicd/runs/${next.id}`)
  }

  const tabs: {
    value: RunTabId
    label: string
    icon: React.ReactNode
    count?: number
    tone?: "danger"
    content: React.ReactNode
  }[] = [
    {
      value: "summary",
      label: "Summary",
      icon: <LayoutListIcon />,
      content: (
        <RunSummary
          run={run}
          pipeline={pipeline}
          selectedJobId={selectedJobId}
          nav={nav}
          onRerunFailed={() => rerun(true)}
        />
      ),
    },
    {
      value: "logs",
      label: "Jobs and logs",
      icon: <TerminalIcon />,
      count: jobs.length,
      content: <JobPanel run={run} selectedId={selectedJobId} nav={nav} />,
    },
    {
      value: "tests",
      label: "Tests",
      icon: <FlaskConicalIcon />,
      count: failedTests || undefined,
      tone: failedTests ? "danger" : undefined,
      content: <TestsTab run={run} nav={nav} />,
    },
    {
      value: "artifacts",
      label: "Artifacts",
      icon: <PackageIcon />,
      count: artifactCount || undefined,
      content: <ArtifactsTab run={run} />,
    },
    {
      value: "deployment",
      label: "Deployment",
      icon: <RocketIcon />,
      count: ownDeployments || undefined,
      content: <DeploymentTab run={run} nav={nav} />,
    },
    {
      value: "changes",
      label: "Changes",
      icon: <GitCommitHorizontalIcon />,
      content: <ChangesTab run={run} />,
    },
    {
      value: "config",
      label: "Config",
      icon: <FileCode2Icon />,
      content: pipeline ? (
        <ConfigTab run={run} pipeline={pipeline} />
      ) : (
        <p className="text-sm text-muted-foreground">
          The pipeline {run.pipelineId} no longer exists, so its definition is
          not available.
        </p>
      ),
    },
  ]

  return (
    <>
      <RunHeader
        run={run}
        pipeline={pipeline}
        attempts={attempts}
        newer={newer}
        older={older}
        gate={gate}
        onCancel={() => setConfirmCancel(true)}
        onRerun={rerun}
      />

      <RunAttention run={run} gate={gate} nav={nav} />

      <Card>
        <CardHeader>
          <CardTitle>Pipeline</CardTitle>
          <CardDescription className="tabular-nums">
            {run.stages.length} stages · {finished} of {jobs.length} jobs
            finished
            {jobs.some((j) => j.status === "Skipped")
              ? ` · ${jobs.filter((j) => j.status === "Skipped").length} skipped`
              : ""}
            . Select a job to read its log.
          </CardDescription>
          {active && (
            <CardAction>
              <LiveDot
                label={
                  running.length
                    ? `${running.length} ${running.length === 1 ? "job" : "jobs"} running`
                    : gate
                      ? "Parked at a gate"
                      : "Queued"
                }
                tone={running.length ? "progress" : gate ? "warning" : "muted"}
              />
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="min-w-0">
          <PipelineGraph
            run={run}
            selectedJobId={nav.tab === "logs" ? selectedJobId : null}
            onSelectJob={(jobId) => nav.openJob(jobId)}
            jobNote={(jobId) => {
              const job = getRunJob(run, jobId)
              return job ? jobBlockedReason(run, job) : undefined
            }}
            ariaLabel={`Pipeline graph of ${runLabel(run)}`}
          />
        </CardContent>
      </Card>

      <Tabs
        value={nav.tab}
        onValueChange={(v) => nav.setTab(v as RunTabId)}
        className="gap-4"
      >
        <div className="-mx-4 overflow-x-auto px-4 lg:-mx-6 lg:px-6">
          <TabsList
            variant="line"
            className="h-9 w-full min-w-max justify-start gap-0 border-b p-0"
          >
            {tabs.map((t) => (
              <TabsTrigger
                key={t.value}
                value={t.value}
                className="group/tab h-full flex-none rounded-none px-3 pb-2 text-sm after:bottom-0! after:h-0.5 data-active:font-medium"
              >
                <span className="text-muted-foreground group-data-active/tab:text-foreground [&_svg]:size-3.5">
                  {t.icon}
                </span>
                {t.label}
                {t.count !== undefined && (
                  <CountPill
                    count={t.count}
                    tone={t.tone ?? "muted"}
                    className={
                      t.tone
                        ? undefined
                        : "transition-colors group-data-active/tab:bg-foreground group-data-active/tab:text-background"
                    }
                  />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabs.map((t) => (
          <TabsContent key={t.value} value={t.value}>
            {nav.tab === t.value ? t.content : null}
          </TabsContent>
        ))}
      </Tabs>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {runLabel(run)}?</AlertDialogTitle>
            <AlertDialogDescription>
              {running.length
                ? `${running.map((j) => j.name).join(", ")} ${running.length === 1 ? "stops" : "stop"} immediately and ${running.length === 1 ? "its runner is" : "their runners are"} released. `
                : ""}
              {jobs.length - finished - running.length > 0
                ? `The ${jobs.length - finished - running.length} jobs that have not started are skipped. `
                : ""}
              {gate
                ? "The deployment waiting on this approval is canceled with it. "
                : ""}
              A canceled run cannot be resumed, only re-run from the start.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep running</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                cancelRunWithToast(run)
                setConfirmCancel(false)
              }}
            >
              Cancel run
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
