"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangleIcon,
  GitBranchIcon,
  LockIcon,
  PlayIcon,
  PlusIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  isRunActive,
  pipelineJobs,
  type Pipeline,
  type Repository,
} from "@/lib/data/cicd"
import { describeBlocked, startRun } from "../engine"
import { KindBadge, PipelineGraph, ProviderIcon, formatSeconds } from "../kit"
import { artifactStore, pipelineStore, repoStore, runStore } from "../store"
import { runHasPage } from "../runs/run-actions"
import { branchesForRepo } from "./selectors"

interface ExtraVariable {
  id: number
  key: string
  value: string
}

/**
 * Manual dispatch. Opens for the pipeline id it is given; the form is keyed
 * by that id so it starts clean every time.
 */
export function RunPipelineDialog({
  pipelineId,
  onClose,
}: {
  pipelineId: string | null
  onClose: () => void
}) {
  const pipeline = pipelineStore.use().find((p) => p.id === pipelineId)
  const repo = repoStore.use().find((r) => r.id === pipeline?.repoId)
  return (
    <Dialog
      open={Boolean(pipeline)}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent className="sm:max-w-2xl">
        {pipeline && (
          <RunForm
            key={pipeline.id}
            pipeline={pipeline}
            repo={repo}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RunForm({
  pipeline,
  repo,
  onClose,
}: {
  pipeline: Pipeline
  repo: Repository | undefined
  onClose: () => void
}) {
  const router = useRouter()
  const runs = runStore.use()
  const artifacts = artifactStore.use()
  const defaultBranch = repo?.defaultBranch ?? "main"
  const branches = React.useMemo(
    () => branchesForRepo(repo, runs),
    // The list is read once when the dialog opens; live runs must not
    // reshuffle the picker while it is in use.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [repo?.id]
  )

  const [branch, setBranch] = React.useState(defaultBranch)
  const [values, setValues] = React.useState<Record<string, string>>({})
  const [extra, setExtra] = React.useState<ExtraVariable[]>([])
  const [skipCache, setSkipCache] = React.useState(false)
  const [dryRun, setDryRun] = React.useState(false)
  const images = artifacts.filter(
    (a) => a.repoId === pipeline.repoId && a.type === "Container image"
  )
  const shippable = images.filter((a) => !a.quarantined)
  const [artifactId, setArtifactId] = React.useState(shippable[0]?.id ?? "")

  const jobs = pipelineJobs(pipeline)
  const offDefault = branch !== defaultBranch
  const skipped = offDefault ? jobs.filter((j) => j.defaultBranchOnly) : []
  const willRun = jobs.length - skipped.length
  const gates = jobs.filter((j) => j.manual && !skipped.includes(j))
  const typicalSec = pipeline.stages.reduce(
    (sum, stage) =>
      sum +
      Math.max(
        0,
        ...stage.jobs
          .filter((j) => !skipped.includes(j))
          .map((j) => j.typicalSec)
      ),
    0
  )
  const superseded =
    pipeline.concurrency.policy === "cancel"
      ? runs.filter(
          (r) =>
            r.pipelineId === pipeline.id &&
            r.branch === branch &&
            isRunActive(r)
        )
      : []

  const overrides = Object.entries(values).filter(
    ([key, value]) =>
      value !== pipeline.variables.find((v) => v.key === key)?.value
  )
  const extras = extra.filter((v) => v.key.trim())
  const overrideCount =
    overrides.length + extras.length + Number(skipCache) + Number(dryRun)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const variables: Record<string, string> = {
      ...Object.fromEntries(overrides),
      ...Object.fromEntries(extras.map((v) => [v.key.trim(), v.value])),
    }
    if (skipCache) variables.CI_SKIP_CACHE = "true"
    if (dryRun) variables.DRY_RUN = "true"
    const result = startRun(pipeline.id, {
      branch,
      variables,
      trigger: "manual",
      artifactId: pipeline.kind === "CD" ? artifactId || undefined : undefined,
    })
    if (!result.ok) {
      toast.error("Run not started", {
        description: describeBlocked(result.blocked),
      })
      return
    }
    const run = result.value
    toast.success(`Run #${run.number} queued`, {
      description: `${pipeline.name} on ${branch}${
        superseded.length
          ? `. ${superseded.length} run in flight was canceled.`
          : ""
      }`,
      // Runs past the ids reserved for this session have no prerendered page.
      action: runHasPage(run.id)
        ? {
            label: "View run",
            onClick: () => router.push(`/cicd/runs/${run.id}`),
          }
        : undefined,
    })
    onClose()
  }

  const branchItems = branches.map((b) => ({ value: b, label: b }))
  const artifactItems = images.map((a) => ({
    value: a.id,
    label: `${a.version}${a.quarantined ? " (quarantined)" : ""}`,
  }))

  const options = (
    <>
      <OptionRow
        id="run-skip-cache"
        label="Skip cache"
        hint={
          pipeline.cache
            ? "Sets CI_SKIP_CACHE=true for this run."
            : "This pipeline has no cache configured."
        }
        checked={skipCache}
        disabled={!pipeline.cache}
        onChange={setSkipCache}
      />
      <OptionRow
        id="run-dry"
        label="Dry run"
        hint="Sets DRY_RUN=true so scripts can skip side effects."
        checked={dryRun}
        onChange={setDryRun}
      />
    </>
  )

  return (
    <form onSubmit={submit} className="grid min-w-0 gap-4">
      <DialogHeader>
        <DialogTitle>Run pipeline</DialogTitle>
        <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-foreground">{pipeline.name}</span>
          <KindBadge kind={pipeline.kind} size="sm" />
          {repo && (
            <span className="inline-flex items-center gap-1 font-mono text-xs">
              <ProviderIcon provider={repo.provider} decorative />
              {repo.fullName}
            </span>
          )}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="run-branch">Branch</FieldLabel>
          <Select
            value={branch}
            onValueChange={(v) => v && setBranch(String(v))}
            items={branchItems}
          >
            <SelectTrigger id="run-branch" className="w-full font-mono text-xs">
              <GitBranchIcon className="size-3.5 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {branchItems.map((b) => (
                <SelectItem
                  key={b.value}
                  value={b.value}
                  className="font-mono text-xs"
                >
                  {b.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>
            Runs the head commit of the branch.
            {offDefault &&
              skipped.length > 0 &&
              ` ${skipped.length} ${skipped.length === 1 ? "job runs" : "jobs run"} only on ${defaultBranch}.`}
          </FieldDescription>
        </Field>
        {pipeline.kind === "CD" ? (
          <Field>
            <FieldLabel htmlFor="run-artifact">Version to ship</FieldLabel>
            <Select
              value={artifactId}
              onValueChange={(v) => v && setArtifactId(String(v))}
              items={artifactItems}
              disabled={!images.length}
            >
              <SelectTrigger
                id="run-artifact"
                className="w-full font-mono text-xs"
              >
                <SelectValue placeholder="No image published yet" />
              </SelectTrigger>
              <SelectContent>
                {images.slice(0, 12).map((a) => (
                  <SelectItem
                    key={a.id}
                    value={a.id}
                    disabled={a.quarantined}
                    className="font-mono text-xs"
                  >
                    {a.version}
                    {a.quarantined && (
                      <span className="font-sans text-danger-text">
                        quarantined
                      </span>
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              {images.length
                ? "The verify job checks signature, provenance and policy gates before anything deploys."
                : "Run the CI pipeline on the default branch to publish one."}
            </FieldDescription>
          </Field>
        ) : (
          <div className="flex flex-col justify-center gap-2.5 rounded-lg border bg-muted/30 px-3 py-2.5">
            {options}
          </div>
        )}
      </div>

      {pipeline.kind === "CD" && (
        <div className="grid gap-2.5 rounded-lg border bg-muted/30 px-3 py-2.5 sm:grid-cols-2 sm:gap-6">
          {options}
        </div>
      )}

      <section className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Eyebrow as="h3">Variables</Eyebrow>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() =>
              setExtra((list) => [
                ...list,
                {
                  id: (list.at(-1)?.id ?? 0) + 1,
                  key: "",
                  value: "",
                },
              ])
            }
          >
            <PlusIcon /> Add variable
          </Button>
        </div>
        {pipeline.variables.length === 0 && extra.length === 0 ? (
          <p className="rounded-lg border border-dashed px-3 py-3 text-xs text-muted-foreground">
            This pipeline defines no variables. Add one to pass a value to this
            run only.
          </p>
        ) : (
          <div className="divide-y rounded-lg border">
            {pipeline.variables.map((v) => {
              const value = values[v.key] ?? v.value
              const changed = !v.secretId && value !== v.value
              return (
                <div
                  key={v.key}
                  className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-2 px-2.5 py-1.5"
                >
                  <label
                    htmlFor={`run-var-${v.key}`}
                    className="flex min-w-0 items-center gap-1.5 font-mono text-xs"
                  >
                    <span className="truncate">{v.key}</span>
                    {changed && (
                      <span className="shrink-0 rounded-sm bg-info/10 px-1 font-sans text-3xs font-medium text-info-text">
                        override
                      </span>
                    )}
                  </label>
                  {v.secretId ? (
                    <span
                      id={`run-var-${v.key}`}
                      className="flex h-7 min-w-0 items-center gap-1.5 rounded-md bg-muted/50 px-2 font-mono text-xs text-muted-foreground"
                      title={`Secret ${v.secretId}: masked in logs and not editable per run`}
                    >
                      <LockIcon className="size-3 shrink-0" />
                      <span aria-hidden>••••••••••••</span>
                      <span className="sr-only">Secret, masked</span>
                      <span className="ml-auto truncate font-sans text-2xs">
                        secret
                      </span>
                    </span>
                  ) : (
                    <Input
                      id={`run-var-${v.key}`}
                      value={value}
                      onChange={(e) =>
                        setValues((s) => ({ ...s, [v.key]: e.target.value }))
                      }
                      className="h-7 font-mono text-xs"
                    />
                  )}
                </div>
              )
            })}
            {extra.map((v) => (
              <div
                key={v.id}
                className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2 px-2.5 py-1.5"
              >
                <Input
                  value={v.key}
                  placeholder="KEY"
                  aria-label="Variable name"
                  onChange={(e) =>
                    setExtra((list) =>
                      list.map((x) =>
                        x.id === v.id
                          ? {
                              ...x,
                              key: e.target.value
                                .toUpperCase()
                                .replace(/[^A-Z0-9_]/g, "_"),
                            }
                          : x
                      )
                    )
                  }
                  className="h-7 font-mono text-xs"
                />
                <Input
                  value={v.value}
                  placeholder="value"
                  aria-label={`Value of ${v.key || "new variable"}`}
                  onChange={(e) =>
                    setExtra((list) =>
                      list.map((x) =>
                        x.id === v.id ? { ...x, value: e.target.value } : x
                      )
                    )
                  }
                  className="h-7 font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove ${v.key || "variable"}`}
                  onClick={() =>
                    setExtra((list) => list.filter((x) => x.id !== v.id))
                  }
                >
                  <XIcon />
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <Eyebrow as="h3">What will run</Eyebrow>
          <p className="text-xs text-muted-foreground tabular-nums">
            {willRun} {willRun === 1 ? "job" : "jobs"} in{" "}
            {pipeline.stages.length} stages · typically{" "}
            {formatSeconds(typicalSec)}
            {gates.length > 0 && ` · stops at ${gates[0].name}`}
          </p>
        </div>
        <div className="min-w-0 rounded-lg border bg-muted/20 p-2">
          <PipelineGraph
            pipeline={pipeline}
            variant="compact"
            ariaLabel={`Stages and jobs of ${pipeline.name}`}
            jobNote={(id) =>
              skipped.some((j) => j.id === id)
                ? `Skipped on ${branch}: runs only on ${defaultBranch}`
                : undefined
            }
          />
        </div>
        {superseded.length > 0 && (
          <p className="flex items-start gap-1.5 text-xs text-warning-text">
            <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Run #{superseded[0].number} is in flight on {branch}. The
              concurrency policy cancels it when this run starts.
            </span>
          </p>
        )}
      </section>

      <DialogFooter className="sm:items-center">
        <p className="mr-auto hidden text-xs text-muted-foreground sm:block">
          {overrideCount
            ? `${overrideCount} ${overrideCount === 1 ? "override" : "overrides"} for this run only`
            : "Runs with the pipeline defaults"}
        </p>
        <DialogClose render={<Button type="button" variant="outline" />}>
          Cancel
        </DialogClose>
        <Button type="submit">
          <PlayIcon /> Run pipeline
        </Button>
      </DialogFooter>
    </form>
  )
}

function OptionRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch
        id={id}
        size="sm"
        className="mt-1"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
  )
}
