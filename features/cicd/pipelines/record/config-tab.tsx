"use client"

import { useUrlParam } from "../../use-url-state"
import * as React from "react"
import { cn } from "cn"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CodeIcon,
  HandIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  ShuffleIcon,
  TriangleAlertIcon,
  WorkflowIcon,
} from "lucide-react"
import { toast } from "sonner"

import { RecordSection } from "@/components/record/record-section"
import { Eyebrow } from "@/components/shared/eyebrow"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  pipelineYaml,
  type Pipeline,
  type PipelineJobDef,
  type PipelineStageDef,
  type Repository,
} from "@/lib/data/cicd"
import {
  JobKindIcon,
  MonoTag,
  PipelineGraph,
  formatSeconds,
  jobKindLabel,
} from "../../kit"
import { pipelineStore } from "../../store"
import { updatePipeline } from "../actions"
import {
  addBlocked,
  addJob,
  addableKinds,
  allJobs,
  configWarnings,
  describeChanges,
  moveBlocked,
  moveJob,
  removeJob,
  updateJob,
  type ConfigChange,
} from "./config-edit"
import { JobEditorSheet } from "./job-editor-sheet"
import { YamlView, diffLines } from "./yaml-view"

const changeIcon: Record<ConfigChange["type"], React.ReactNode> = {
  added: <PlusIcon className="text-success-text" />,
  removed: <MinusIcon className="text-danger-text" />,
  changed: <PencilIcon className="text-info-text" />,
  moved: <ShuffleIcon className="text-muted-foreground" />,
}

/**
 * Configuration: the same definition as a visual editor or as YAML. Edits go
 * to a draft that the graph, the stage columns and the YAML all render, and
 * reach the pipeline only on Save.
 */
export function ConfigTab({
  pipeline,
  repo,
  draft,
  onDraft,
}: {
  pipeline: Pipeline
  repo: Repository | undefined
  draft: PipelineStageDef[] | null
  onDraft: (next: PipelineStageDef[] | null) => void
}) {
  const pipelines = pipelineStore.use()
  const [modeParam, setMode] = useUrlParam("mode")
  const mode = modeParam === "yaml" ? "yaml" : "visual"
  const [jobParam, setJob] = useUrlParam("job")
  const [reviewing, setReviewing] = React.useState(false)

  const stages = draft ?? pipeline.stages
  const working = React.useMemo(
    () => ({ ...pipeline, stages }),
    [pipeline, stages]
  )
  const savedYaml = React.useMemo(
    () => pipelineYaml(pipeline, pipelines),
    [pipeline, pipelines]
  )
  const yaml = React.useMemo(
    () => pipelineYaml(working, pipelines),
    [working, pipelines]
  )
  const changes = React.useMemo(
    () => (draft ? describeChanges(pipeline.stages, draft) : []),
    [pipeline.stages, draft]
  )
  const changedIds = new Set(changes.map((c) => c.jobId))
  const jobs = allJobs(stages)

  /** Commit an edit to the draft; an edit that restores the saved config clears it. */
  function edit(next: PipelineStageDef[]) {
    onDraft(
      JSON.stringify(next) === JSON.stringify(pipeline.stages) ? null : next
    )
  }

  function save() {
    if (!draft) return
    const lines = diffLines(savedYaml, yaml)
    updatePipeline(
      pipeline,
      { stages: draft },
      {
        action: "config_updated",
        summary: `Updated the configuration of ${pipeline.name}: ${changes.map((c) => c.text).join("; ")}`,
        before: `${allJobs(pipeline.stages).length} jobs`,
        after: `${allJobs(draft).length} jobs`,
      }
    )
    toast.success("Configuration saved", {
      description: `${changes.length} ${changes.length === 1 ? "change" : "changes"} to ${pipeline.file} (+${lines.added.size} -${lines.removed} lines). They apply from the next run.`,
    })
    onDraft(null)
    setReviewing(false)
  }

  return (
    <div className={cn("flex flex-col gap-4", draft && "pb-20")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <ToggleGroup
          value={[mode]}
          onValueChange={(v) =>
            v[0] && setMode(v[0] === "yaml" ? "yaml" : null)
          }
          aria-label="Edit configuration as"
          variant="outline"
          size="sm"
        >
          <ToggleGroupItem value="visual" className="gap-1.5 px-2.5 text-xs">
            <WorkflowIcon /> Visual
          </ToggleGroupItem>
          <ToggleGroupItem value="yaml" className="gap-1.5 px-2.5 text-xs">
            <CodeIcon /> YAML
          </ToggleGroupItem>
        </ToggleGroup>
        <p className="text-xs text-muted-foreground tabular-nums">
          {jobs.length} jobs in {stages.length} stages ·{" "}
          <span className="font-mono">{pipeline.file}</span>
        </p>
      </div>

      {mode === "yaml" ? (
        <>
          <YamlView
            text={yaml}
            baseline={savedYaml}
            filename={pipeline.file}
            maxHeight="max-h-[44rem]"
          />
          <p className="text-xs text-muted-foreground">
            Generated from the definition, so it always matches the graph.
            Switch to Visual to change jobs; triggers, variables and settings
            have their own tabs.
          </p>
        </>
      ) : (
        <>
          <RecordSection
            title="Graph"
            description="Select a job to edit it. The graph follows the draft."
            contentClassName="min-w-0"
          >
            <PipelineGraph
              pipeline={working}
              selectedJobId={jobParam}
              onSelectJob={setJob}
              ariaLabel={`Draft stages and jobs of ${pipeline.name}`}
              jobNote={(id) =>
                changedIds.has(id) ? "Changed in this draft" : undefined
              }
            />
          </RecordSection>

          <div className="flex flex-col gap-4 md:flex-row md:items-stretch md:overflow-x-auto md:pb-2">
            {stages.map((stage, index) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                index={index}
                stages={stages}
                changedIds={changedIds}
                onEdit={setJob}
                onMove={(jobId, dir) => edit(moveJob(stages, jobId, dir))}
                onAdd={(kind) => {
                  if (!repo) return
                  const result = addJob(stages, stage.id, kind, repo)
                  edit(result.stages)
                  if (result.jobId) setJob(result.jobId)
                }}
                canAdd={Boolean(repo)}
              />
            ))}
          </div>
        </>
      )}

      <JobEditorSheet
        stages={stages}
        jobId={mode === "visual" ? jobParam : null}
        onClose={() => setJob(null)}
        onApply={(jobId, patch) => edit(updateJob(stages, jobId, patch))}
        onRemove={(jobId) => edit(removeJob(stages, jobId))}
      />

      {draft && (
        <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center">
          <div
            role="status"
            className="pointer-events-auto flex w-full max-w-2xl flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-popover px-3 py-2 text-popover-foreground shadow-lg ring-1 ring-foreground/5"
          >
            <span className="size-2 shrink-0 rounded-full bg-warning" />
            <p className="min-w-0 flex-1 basis-40 text-sm">
              <span className="font-medium tabular-nums">
                {changes.length} unsaved{" "}
                {changes.length === 1 ? "change" : "changes"}
              </span>
              <span className="hidden text-muted-foreground sm:inline">
                {" "}
                · {changes[0]?.text}
                {changes.length > 1 && ` and ${changes.length - 1} more`}
              </span>
            </p>
            <Button variant="ghost" size="sm" onClick={() => onDraft(null)}>
              Discard
            </Button>
            <Button size="sm" onClick={() => setReviewing(true)}>
              Review and save
            </Button>
          </div>
        </div>
      )}

      <Dialog open={reviewing && Boolean(draft)} onOpenChange={setReviewing}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Save configuration</DialogTitle>
            <DialogDescription>
              These changes are written to{" "}
              <span className="font-mono text-xs">{pipeline.file}</span> and
              apply from the next run. Runs in flight keep the definition they
              started with.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
            {changes.map((c, i) => (
              <li
                key={i}
                className="flex items-start gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-sm"
              >
                <span className="mt-0.5 shrink-0 [&_svg]:size-3.5">
                  {changeIcon[c.type]}
                </span>
                <span className="min-w-0">{c.text}</span>
              </li>
            ))}
          </ul>
          {draft && configWarnings(draft).length > 0 && (
            <ul className="flex flex-col gap-1 text-xs text-warning-text">
              {configWarnings(draft).map((w) => (
                <li key={w} className="flex items-start gap-1.5">
                  <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                  {w}
                </li>
              ))}
            </ul>
          )}
          <DialogFooter className="sm:items-center">
            <p className="mr-auto hidden font-mono text-xs tabular-nums sm:block">
              <span className="text-success-text">
                +{diffLines(savedYaml, yaml).added.size}
              </span>{" "}
              <span className="text-danger-text">
                -{diffLines(savedYaml, yaml).removed}
              </span>{" "}
              <span className="font-sans text-muted-foreground">lines</span>
            </p>
            <DialogClose render={<Button variant="outline" />}>
              Keep editing
            </DialogClose>
            <Button onClick={save}>Save changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function StageColumn({
  stage,
  index,
  stages,
  changedIds,
  onEdit,
  onMove,
  onAdd,
  canAdd,
}: {
  stage: PipelineStageDef
  index: number
  stages: PipelineStageDef[]
  changedIds: Set<string>
  onEdit: (jobId: string) => void
  onMove: (jobId: string, direction: -1 | 1) => void
  onAdd: (kind: PipelineJobDef["kind"]) => void
  canAdd: boolean
}) {
  const blocked = addBlocked(stage)
  return (
    <section
      aria-label={`${stage.name} stage`}
      className="flex min-w-0 flex-col rounded-xl border bg-card md:max-w-md md:min-w-64 md:flex-1"
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-2xs font-medium text-muted-foreground tabular-nums">
          {index + 1}
        </span>
        <Eyebrow as="h3" className="min-w-0 truncate">
          {stage.name}
        </Eyebrow>
        <span className="ml-auto text-2xs text-muted-foreground tabular-nums">
          {stage.jobs.length} {stage.jobs.length === 1 ? "job" : "jobs"}
        </span>
      </header>
      <ul className="flex flex-col divide-y">
        {stage.jobs.map((job) => {
          const up = moveBlocked(stages, job.id, -1)
          const down = moveBlocked(stages, job.id, 1)
          return (
            <li
              key={job.id}
              className={cn(
                "group/job relative flex items-start gap-2 border-l-2 border-l-transparent py-2 pr-1.5 pl-2.5",
                changedIds.has(job.id) && "border-l-warning bg-warning/5"
              )}
            >
              <JobKindIcon
                kind={job.kind}
                className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
              />
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onEdit(job.id)}
                  className="block max-w-full truncate rounded-sm text-left text-sm font-medium underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  aria-label={`Edit ${job.name}`}
                >
                  {job.name}
                </button>
                <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                  {job.runsOn}
                </p>
                <p className="truncate text-xs text-muted-foreground tabular-nums">
                  {job.manual
                    ? "Waits for approval"
                    : `~${formatSeconds(job.typicalSec)}`}
                  {" · "}
                  {job.timeoutMin >= 120
                    ? `${Math.round(job.timeoutMin / 60)} h`
                    : `${job.timeoutMin} min`}{" "}
                  timeout
                </p>
                {(job.needs.length > 0 ||
                  job.manual ||
                  job.allowFailure ||
                  job.matrix) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {job.needs.length > 0 && (
                      <span className="text-2xs text-muted-foreground">
                        needs
                      </span>
                    )}
                    {job.needs.map((n) => (
                      <MonoTag key={n} value={n} />
                    ))}
                    {job.matrix && (
                      <MonoTag
                        value={`${job.matrix.key} ×${job.matrix.values.length}`}
                        variant="outline"
                      />
                    )}
                    {job.manual && (
                      <span className="inline-flex h-5 items-center gap-1 rounded-sm bg-warning/15 px-1.5 text-2xs font-medium text-warning-text">
                        <HandIcon className="size-3" /> gate
                      </span>
                    )}
                    {job.allowFailure && (
                      <span className="inline-flex h-5 items-center rounded-sm bg-muted px-1.5 text-2xs text-muted-foreground">
                        may fail
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="relative flex shrink-0 flex-col">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  disabled={Boolean(up)}
                  title={up ?? "Move up"}
                  aria-label={`Move ${job.name} up`}
                  onClick={() => onMove(job.id, -1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  disabled={Boolean(down)}
                  title={down ?? "Move down"}
                  aria-label={`Move ${job.name} down`}
                  onClick={() => onMove(job.id, 1)}
                >
                  <ArrowDownIcon />
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="mt-auto border-t p-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start text-muted-foreground"
                disabled={Boolean(blocked) || !canAdd}
                title={blocked}
              />
            }
          >
            <PlusIcon /> {blocked ?? "Add job"}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {addableKinds.map((kind) => (
              <DropdownMenuItem key={kind} onClick={() => onAdd(kind)}>
                <JobKindIcon kind={kind} className="size-3.5" />
                {jobKindLabel(kind)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </section>
  )
}
