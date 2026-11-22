"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { cn } from "cn"
import { CheckIcon, SparklesIcon } from "lucide-react"
import { toast } from "sonner"

import { Eyebrow } from "@/components/shared/eyebrow"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  pipelineJobs,
  pipelineYaml,
  type Pipeline,
  type PipelineTrigger,
} from "@/lib/data/cicd"
import { currentUser } from "@/lib/data/users"
import { logCicd } from "../engine"
import {
  PipelineGraph,
  ProviderIcon,
  pipelineKindIcon,
  triggerIcon,
} from "../kit"
import { pipelineStore, repoStore } from "../store"
import { pipelineTarget, stamp } from "./actions"
import { YamlView } from "./record/yaml-view"
import { nextPipelineId } from "./reserved"
import {
  buildPipeline,
  defaultPipelineName,
  getTemplate,
  pipelineTemplates,
  suggestedTemplate,
  type TemplateId,
} from "./templates"
import {
  TriggerFields,
  defaultTrigger,
  triggerCopy,
  triggerKinds,
  type TriggerKind,
} from "./trigger-fields"

/** Create flow: template, repository, triggers, live graph and YAML preview. */
export function NewPipelineSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        {open && <NewPipelineForm onDone={() => onOpenChange(false)} />}
      </SheetContent>
    </Sheet>
  )
}

function NewPipelineForm({ onDone }: { onDone: () => void }) {
  const router = useRouter()
  const pipelines = pipelineStore.use()
  const repos = repoStore.use()

  const [repoId, setRepoId] = React.useState(repos[0]?.id ?? "")
  const repo = repos.find((r) => r.id === repoId) ?? repos[0]
  const [templateId, setTemplateId] = React.useState<TemplateId>(
    () => suggestedTemplate(repo).id
  )
  const template = getTemplate(templateId)
  const [name, setName] = React.useState<string | null>(null)
  const [triggers, setTriggers] = React.useState<PipelineTrigger[]>(() =>
    template.triggers(repo)
  )
  const [preview, setPreview] = React.useState<"graph" | "yaml">("graph")

  const id = nextPipelineId(pipelines.map((p) => p.id))
  // Suggested name, numbered when the repository already has one like it.
  const baseName = defaultPipelineName(template, repo)
  const names = new Set(pipelines.map((p) => p.name.toLowerCase()))
  let suggestedName = baseName
  for (let n = 2; names.has(suggestedName.toLowerCase()); n++)
    suggestedName = `${baseName} ${n}`
  const resolvedName = name ?? suggestedName
  const nameTaken = pipelines.some(
    (p) => p.name.toLowerCase() === resolvedName.trim().toLowerCase()
  )

  const built = buildPipeline(
    { templateId, repoId: repo.id, name: resolvedName, triggers },
    repo,
    { id: id ?? "pl-new-00", ownerId: currentUser.id, at: stamp() }
  )
  // Two pipelines cannot share a config file in one repository.
  const takenFiles = new Set(
    pipelines.filter((p) => p.repoId === repo.id).map((p) => p.file)
  )
  let file = built.file
  for (let n = 2; takenFiles.has(file); n++)
    file = built.file.replace(/\.yml$/, `-${n}.yml`)
  const draft: Pipeline = { ...built, file }
  const yaml = pipelineYaml(draft, [...pipelines, draft])
  const jobs = pipelineJobs(draft)
  const fileMoved = file !== built.file

  const problem = !id
    ? "This workspace has used every slot for pipelines created in a session. Reload to start over."
    : !resolvedName.trim()
      ? "Give the pipeline a name."
      : nameTaken
        ? "Another pipeline already has this name."
        : triggers.length === 0
          ? "Switch on at least one trigger, or nothing can start a run."
          : undefined

  function chooseTemplate(next: TemplateId) {
    setTemplateId(next)
    setTriggers(getTemplate(next).triggers(repo))
  }

  function chooseRepo(next: string) {
    const nextRepo = repos.find((r) => r.id === next)
    if (!nextRepo) return
    setRepoId(next)
    setTriggers(template.triggers(nextRepo))
  }

  function toggleTrigger(kind: TriggerKind, on: boolean) {
    setTriggers((list) =>
      on
        ? [...list, defaultTrigger(kind, draft, repo, pipelines)].sort(
            (a, b) =>
              triggerKinds.indexOf(a.kind) - triggerKinds.indexOf(b.kind)
          )
        : list.filter((t) => t.kind !== kind)
    )
  }

  function create() {
    if (problem || !id) return
    const at = stamp()
    pipelineStore.add({ ...draft, createdAt: at, updatedAt: at }, "end")
    logCicd({
      action: "cicd.pipeline.created",
      target: pipelineTarget(draft),
      summary: `Created ${draft.name} from the ${template.name} template`,
      after: `${jobs.length} jobs in ${draft.stages.length} stages`,
    })
    toast.success(`${draft.name} created`, {
      description: `${draft.file} in ${repo.fullName}. No run has started yet.`,
    })
    onDone()
    router.push(`/cicd/pipelines/${id}`)
  }

  const repoItems = repos.map((r) => ({ value: r.id, label: r.fullName }))

  return (
    <>
      <SheetHeader className="border-b px-6 py-5">
        <SheetTitle>New pipeline</SheetTitle>
        <SheetDescription>
          Start from a template, point it at a repository and choose what starts
          it. The graph and the config update as you go.
        </SheetDescription>
      </SheetHeader>
      <SheetBody className="flex flex-col gap-7">
        <Step n={1} title="Template">
          <div
            role="radiogroup"
            aria-label="Pipeline template"
            className="grid gap-2 sm:grid-cols-2"
          >
            {pipelineTemplates.map((t) => {
              const selected = t.id === templateId
              const stages = t.stages(repo)
              const suggested = suggestedTemplate(repo).id === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => chooseTemplate(t.id)}
                  className={cn(
                    "group/tpl flex min-w-0 flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected
                      ? "border-brand/60 bg-brand/5 ring-1 ring-brand/30"
                      : "hover:bg-muted/50"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground",
                        selected && "border-brand/40 text-brand"
                      )}
                    >
                      {React.createElement(pipelineKindIcon(t.kind), {
                        className: "size-3.5",
                      })}
                    </span>
                    <span className="min-w-0 truncate text-sm font-medium">
                      {t.name}
                    </span>
                    {selected ? (
                      <CheckIcon className="ml-auto size-4 shrink-0 text-brand" />
                    ) : (
                      suggested && (
                        <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-2xs text-muted-foreground">
                          <SparklesIcon className="size-3" /> Suggested
                        </span>
                      )
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t.summary}
                  </span>
                  <span className="mt-auto pt-1 text-2xs text-muted-foreground tabular-nums">
                    {t.kind} · {stages.length} stages ·{" "}
                    {stages.reduce((s, st) => s + st.jobs.length, 0)} jobs
                  </span>
                </button>
              )
            })}
          </div>
          <p className="text-xs text-muted-foreground">{template.fit}</p>
        </Step>

        <Step n={2} title="Repository">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="new-pl-repo">Repository</FieldLabel>
              <Select
                value={repo.id}
                onValueChange={(v) => v && chooseRepo(String(v))}
                items={repoItems}
              >
                <SelectTrigger
                  id="new-pl-repo"
                  className="w-full font-mono text-xs"
                >
                  <ProviderIcon provider={repo.provider} decorative />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {repos.map((r) => (
                    <SelectItem
                      key={r.id}
                      value={r.id}
                      className="font-mono text-xs"
                    >
                      {r.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                {repo.language} · default branch{" "}
                <span className="font-mono">{repo.defaultBranch}</span>
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="new-pl-name">Name</FieldLabel>
              <Input
                id="new-pl-name"
                value={resolvedName}
                aria-invalid={nameTaken || undefined}
                onChange={(e) => setName(e.target.value)}
              />
              <FieldDescription className="truncate font-mono">
                {draft.file}
                {fileMoved && (
                  <span className="font-sans"> · next free path</span>
                )}
              </FieldDescription>
            </Field>
          </div>
        </Step>

        <Step n={3} title="Triggers">
          <div className="divide-y rounded-lg border">
            {triggerKinds.map((kind) => {
              const trigger = triggers.find((t) => t.kind === kind)
              return (
                <div key={kind} className="flex flex-col gap-3 px-3 py-2.5">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 text-muted-foreground">
                      {React.createElement(triggerIcon(kind), {
                        className: "size-4",
                      })}
                    </span>
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor={`new-pl-trigger-${kind}`}
                        className="text-sm font-medium"
                      >
                        {triggerCopy[kind].title}
                      </label>
                      <p className="text-xs text-muted-foreground">
                        {triggerCopy[kind].description}
                      </p>
                    </div>
                    <Switch
                      id={`new-pl-trigger-${kind}`}
                      size="sm"
                      className="mt-1"
                      checked={Boolean(trigger)}
                      onCheckedChange={(on) => toggleTrigger(kind, on)}
                    />
                  </div>
                  {trigger && trigger.kind !== "manual" && (
                    <TriggerFields
                      trigger={trigger}
                      pipelines={pipelines}
                      idPrefix="new-pl"
                      className="pl-6.5"
                      onChange={(next) =>
                        setTriggers((list) =>
                          list.map((t) => (t.kind === kind ? next : t))
                        )
                      }
                    />
                  )}
                </div>
              )
            })}
          </div>
        </Step>

        <Step
          n={4}
          title="Preview"
          aside={
            <ToggleGroup
              value={[preview]}
              onValueChange={(v) =>
                v[0] && setPreview(v[0] as "graph" | "yaml")
              }
              aria-label="Preview as"
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="graph" className="text-xs">
                Graph
              </ToggleGroupItem>
              <ToggleGroupItem value="yaml" className="text-xs">
                YAML
              </ToggleGroupItem>
            </ToggleGroup>
          }
        >
          {preview === "graph" ? (
            <div className="min-w-0 rounded-lg border bg-muted/20 p-2">
              <PipelineGraph
                pipeline={draft}
                variant="compact"
                ariaLabel={`Stages and jobs of ${draft.name}`}
              />
            </div>
          ) : (
            <YamlView text={yaml} filename={draft.file} maxHeight="max-h-80" />
          )}
          <p className="text-xs text-muted-foreground tabular-nums">
            {jobs.length} jobs in {draft.stages.length} stages ·{" "}
            {draft.variables.length} variables ·{" "}
            {draft.cache ? "dependency cache on" : "no cache"}. Everything can
            be changed on the pipeline after it is created.
          </p>
        </Step>
      </SheetBody>
      <SheetFooterActions
        tertiary={
          problem && (
            <p className="min-w-0 text-xs text-warning-text">{problem}</p>
          )
        }
        primary={
          <Button onClick={create} disabled={Boolean(problem)}>
            Create pipeline
          </Button>
        }
      />
    </>
  )
}

function Step({
  n,
  title,
  aside,
  children,
}: {
  n: number
  title: string
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-2xs font-medium text-muted-foreground tabular-nums">
          {n}
        </span>
        <Eyebrow as="h3">{title}</Eyebrow>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </section>
  )
}
