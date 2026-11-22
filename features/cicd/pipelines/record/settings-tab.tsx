"use client"

import * as React from "react"
import { cn } from "cn"
import { toast } from "sonner"

import { RecordSection } from "@/components/record/record-section"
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
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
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
  type Pipeline,
  type PipelineConcurrency,
  type PipelineRun,
} from "@/lib/data/cicd"
import { getUser, users } from "@/lib/data/users"
import { pipelineStore } from "../../store"
import { deletePipeline, resumePipeline, updatePipeline } from "../actions"
import { patchPipelineExtras, usePipelineExtras } from "../extras-store"
import { CommitInput } from "../trigger-fields"

const policies: {
  value: PipelineConcurrency["policy"]
  title: string
  description: string
}[] = [
  {
    value: "cancel",
    title: "Cancel in progress",
    description:
      "A newer run on the same branch cancels the older one. Best for pull request checks.",
  },
  {
    value: "queue",
    title: "Queue",
    description: "Runs wait their turn. Best for deploys, where order matters.",
  },
  {
    value: "allow",
    title: "Run in parallel",
    description: "Runs do not wait for each other, up to the limit.",
  },
]

const days = (list: number[]) =>
  list.map((d) => ({ value: String(d), label: `${d} days` }))
const logOptions = days([30, 90, 180, 365])
const artifactOptions = days([7, 14, 30, 90])
const timeoutOptions = [30, 60, 120, 240, 480].map((m) => ({
  value: String(m),
  label: m >= 120 ? `${m / 60} hours` : `${m} minutes`,
}))
const limitOptions = [1, 2, 3, 5].map((n) => ({
  value: String(n),
  label: n === 1 ? "1 run" : `${n} runs`,
}))

const withCurrent = (
  options: { value: string; label: string }[],
  value: number,
  label: (v: number) => string
) =>
  options.some((o) => o.value === String(value))
    ? options
    : [...options, { value: String(value), label: label(value) }]

/** Everything about how the pipeline runs that is not a job or a trigger. */
export function SettingsTab({
  pipeline,
  runs,
  onPause,
  onDeleted,
}: {
  pipeline: Pipeline
  runs: PipelineRun[]
  onPause: () => void
  onDeleted: () => void
}) {
  const pipelines = pipelineStore.use()
  const extras = usePipelineExtras(pipeline)
  const [deleting, setDeleting] = React.useState(false)
  const active = runs.filter(isRunActive).length
  const downstream = pipelines.filter((p) =>
    p.triggers.some(
      (t) => t.kind === "upstream" && t.pipelineId === pipeline.id
    )
  )

  /** Patch the definition, log it, and say what changed. */
  function change(
    patch: Partial<Pipeline>,
    action: string,
    title: string,
    description: string
  ) {
    updatePipeline(pipeline, patch, {
      action,
      summary: `${title} on ${pipeline.name}: ${description}`,
    })
    toast.success(title, { description })
  }

  const ownerItems = users
    .slice(0, 14)
    .map((u) => ({ value: u.id, label: u.name }))
  if (!ownerItems.some((o) => o.value === pipeline.ownerId))
    ownerItems.push({
      value: pipeline.ownerId,
      label: getUser(pipeline.ownerId)?.name ?? pipeline.ownerId,
    })
  const { concurrency, retention, cache } = pipeline
  const notify = extras.notifications

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <RecordSection
          title="General"
          description="How the pipeline is listed and who answers for it."
          contentClassName="flex flex-col gap-4"
        >
          <Field>
            <FieldLabel htmlFor="set-name">Name</FieldLabel>
            <CommitInput
              id="set-name"
              value={pipeline.name}
              validate={(v) =>
                !v.trim()
                  ? "Give the pipeline a name."
                  : pipelines.some(
                        (p) =>
                          p.id !== pipeline.id &&
                          p.name.toLowerCase() === v.trim().toLowerCase()
                      )
                    ? "Another pipeline already has this name."
                    : undefined
              }
              onCommit={(v) =>
                change(
                  { name: v.trim() },
                  "renamed",
                  "Pipeline renamed",
                  `Now ${v.trim()}`
                )
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="set-description">Description</FieldLabel>
            <CommitInput
              id="set-description"
              value={pipeline.description}
              onCommit={(v) =>
                change(
                  { description: v.trim() },
                  "description_updated",
                  "Description updated",
                  "Shown under the pipeline name."
                )
              }
            />
            <FieldDescription>
              Press Enter or leave the field to save.
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="set-owner">Owner</FieldLabel>
            <Select
              value={pipeline.ownerId}
              onValueChange={(v) => {
                if (!v || v === pipeline.ownerId) return
                change(
                  { ownerId: String(v) },
                  "owner_changed",
                  "Owner changed",
                  `${getUser(String(v))?.name ?? v} now owns this pipeline.`
                )
              }}
              items={ownerItems}
            >
              <SelectTrigger id="set-owner" className="w-full sm:max-w-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ownerItems.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </RecordSection>

        <RecordSection
          title="Limits and cache"
          description="Stop runaway runs and reuse dependencies between runs."
          contentClassName="flex flex-col gap-4"
        >
          <Field>
            <FieldLabel htmlFor="set-timeout">Run timeout</FieldLabel>
            <Select
              value={String(extras.maxDurationMin)}
              onValueChange={(v) => {
                if (!v || Number(v) === extras.maxDurationMin) return
                patchPipelineExtras(pipeline, { maxDurationMin: Number(v) })
                toast.success("Run timeout updated", {
                  description: `A run is canceled after ${timeoutOptions.find((o) => o.value === v)?.label ?? v}. Job timeouts still apply.`,
                })
              }}
              items={timeoutOptions}
            >
              <SelectTrigger id="set-timeout" className="w-full sm:max-w-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {timeoutOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              Time waiting at an approval gate does not count.
            </FieldDescription>
          </Field>
          <ToggleLine
            id="set-cache"
            label="Dependency cache"
            hint={
              cache
                ? "Restored at the start of each job and saved when the key changes."
                : "Every job installs its dependencies from scratch."
            }
            checked={Boolean(cache)}
            onChange={(on) =>
              change(
                {
                  cache: on
                    ? {
                        key: "deps-${{ runner.os }}-${{ hashFiles('**/*.lock') }}",
                        paths: ["~/.cache"],
                        restoreKeys: ["deps-${{ runner.os }}-"],
                      }
                    : undefined,
                },
                "cache_updated",
                on ? "Cache enabled" : "Cache disabled",
                on
                  ? "Jobs restore dependencies from the next run."
                  : "Jobs install from scratch from the next run."
              )
            }
          />
          {cache && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="set-cache-key">Cache key</FieldLabel>
                <CommitInput
                  id="set-cache-key"
                  value={cache.key}
                  validate={(v) => (v.trim() ? undefined : "Enter a key.")}
                  onCommit={(v) =>
                    change(
                      { cache: { ...cache, key: v.trim() } },
                      "cache_updated",
                      "Cache key updated",
                      "The next run starts a fresh cache."
                    )
                  }
                  className="font-mono text-xs"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="set-cache-paths">Paths</FieldLabel>
                <CommitInput
                  id="set-cache-paths"
                  value={cache.paths.join(", ")}
                  validate={(v) =>
                    v.split(",").some((p) => p.trim())
                      ? undefined
                      : "Enter at least one path."
                  }
                  onCommit={(v) =>
                    change(
                      {
                        cache: {
                          ...cache,
                          paths: v
                            .split(",")
                            .map((p) => p.trim())
                            .filter(Boolean),
                        },
                      },
                      "cache_updated",
                      "Cache paths updated",
                      v
                    )
                  }
                  className="font-mono text-xs"
                />
              </Field>
            </div>
          )}
        </RecordSection>

        <RecordSection
          title="Notifications"
          description="Where run results are announced."
          contentClassName="flex flex-col gap-4"
        >
          <Field>
            <FieldLabel htmlFor="set-channel">Channel</FieldLabel>
            <CommitInput
              id="set-channel"
              value={notify.channel}
              validate={(v) =>
                /^#[a-z0-9_-]+$/.test(v.trim())
                  ? undefined
                  : "Enter a channel such as #ci-alerts."
              }
              onCommit={(v) => {
                patchPipelineExtras(pipeline, {
                  notifications: { ...notify, channel: v.trim() },
                })
                toast.success("Notification channel updated", {
                  description: `Results go to ${v.trim()}.`,
                })
              }}
              className="font-mono text-xs sm:max-w-xs"
            />
          </Field>
          <div className="divide-y rounded-lg border">
            {(
              [
                [
                  "onFailure",
                  "A run fails",
                  "With the failing job and its category.",
                ],
                [
                  "onRecovery",
                  "A run recovers",
                  "The first success after a failure.",
                ],
                ["onSuccess", "Every success", "Noisy on busy pipelines."],
                [
                  "onApproval",
                  "An approval is waiting",
                  "Mentions the approver group.",
                ],
              ] as const
            ).map(([key, label, hint]) => (
              <ToggleLine
                key={key}
                id={`set-notify-${key}`}
                label={label}
                hint={hint}
                checked={notify[key]}
                className="px-3 py-2.5"
                onChange={(on) => {
                  patchPipelineExtras(pipeline, {
                    notifications: { ...notify, [key]: on },
                  })
                  toast.success(
                    on
                      ? `Notifying when: ${label.toLowerCase()}`
                      : `No longer notifying when: ${label.toLowerCase()}`,
                    { description: notify.channel }
                  )
                }}
              />
            ))}
          </div>
        </RecordSection>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <RecordSection
          title="Concurrency"
          description="What happens when a trigger fires while a run is in flight."
          contentClassName="flex flex-col gap-4"
        >
          <div
            role="radiogroup"
            aria-label="Concurrency policy"
            className="flex flex-col gap-2"
          >
            {policies.map((p) => {
              const selected = concurrency.policy === p.value
              return (
                <button
                  key={p.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    if (selected) return
                    change(
                      {
                        concurrency: {
                          ...concurrency,
                          policy: p.value,
                          limit:
                            p.value === "cancel"
                              ? 1
                              : p.value === "allow"
                                ? Math.max(2, concurrency.limit)
                                : concurrency.limit,
                        },
                      },
                      "concurrency_updated",
                      "Concurrency updated",
                      p.title
                    )
                  }}
                  className={cn(
                    "flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected
                      ? "border-brand/60 bg-brand/5 ring-1 ring-brand/30"
                      : "hover:bg-muted/50"
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                      selected ? "border-brand" : "border-input"
                    )}
                  >
                    {selected && (
                      <span className="size-2 rounded-full bg-brand" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{p.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {p.description}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="set-limit">Runs at a time</FieldLabel>
              <Select
                value={String(concurrency.limit)}
                disabled={concurrency.policy === "cancel"}
                onValueChange={(v) => {
                  if (!v || Number(v) === concurrency.limit) return
                  change(
                    { concurrency: { ...concurrency, limit: Number(v) } },
                    "concurrency_updated",
                    "Concurrency updated",
                    `Up to ${v} at a time`
                  )
                }}
                items={withCurrent(
                  limitOptions,
                  concurrency.limit,
                  (n) => `${n} runs`
                )}
              >
                <SelectTrigger id="set-limit" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {withCurrent(
                    limitOptions,
                    concurrency.limit,
                    (n) => `${n} runs`
                  ).map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {concurrency.policy === "cancel" && (
                <FieldDescription>
                  Cancel in progress always keeps one run per branch.
                </FieldDescription>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="set-group">Group</FieldLabel>
              <CommitInput
                id="set-group"
                value={concurrency.group}
                validate={(v) => (v.trim() ? undefined : "Enter a group key.")}
                onCommit={(v) =>
                  change(
                    { concurrency: { ...concurrency, group: v.trim() } },
                    "concurrency_updated",
                    "Concurrency updated",
                    `Group ${v.trim()}`
                  )
                }
                className="font-mono text-xs"
              />
            </Field>
          </div>
        </RecordSection>

        <RecordSection
          title="Retention"
          description="How long run output is kept before it is deleted."
          contentClassName="grid gap-4 sm:grid-cols-2"
        >
          <Field>
            <FieldLabel htmlFor="set-logs">Logs</FieldLabel>
            <Select
              value={String(retention.logsDays)}
              onValueChange={(v) => {
                if (!v || Number(v) === retention.logsDays) return
                change(
                  { retention: { ...retention, logsDays: Number(v) } },
                  "retention_updated",
                  "Log retention updated",
                  `Logs are kept for ${v} days.`
                )
              }}
              items={withCurrent(
                logOptions,
                retention.logsDays,
                (d) => `${d} days`
              )}
            >
              <SelectTrigger id="set-logs" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {withCurrent(
                  logOptions,
                  retention.logsDays,
                  (d) => `${d} days`
                ).map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="set-artifacts">Build artifacts</FieldLabel>
            <Select
              value={String(retention.artifactsDays)}
              onValueChange={(v) => {
                if (!v || Number(v) === retention.artifactsDays) return
                change(
                  { retention: { ...retention, artifactsDays: Number(v) } },
                  "retention_updated",
                  "Artifact retention updated",
                  `Untagged build artifacts expire after ${v} days.`
                )
              }}
              items={withCurrent(
                artifactOptions,
                retention.artifactsDays,
                (d) => `${d} days`
              )}
            >
              <SelectTrigger id="set-artifacts" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {withCurrent(
                  artifactOptions,
                  retention.artifactsDays,
                  (d) => `${d} days`
                ).map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Released versions are kept by the artifact registry whatever this
            says.
          </p>
        </RecordSection>

        <RecordSection
          title="Danger zone"
          description="These change what runs for everyone who depends on this pipeline."
          className="ring-destructive/30"
          contentClassName="flex flex-col divide-y"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-sm font-medium">
                {pipeline.enabled ? "Pause pipeline" : "Resume pipeline"}
              </p>
              <p className="text-xs text-muted-foreground">
                {pipeline.enabled
                  ? "Triggers stop starting runs and manual runs are refused. Runs in flight finish."
                  : `Paused: ${pipeline.pausedReason ?? "no reason given"}. Resuming lets triggers start runs again.`}
              </p>
            </div>
            {pipeline.enabled ? (
              <Button variant="outline" size="sm" onClick={onPause}>
                Pause
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => resumePipeline(pipeline)}
              >
                Resume
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-sm font-medium">Delete pipeline</p>
              <p className="text-xs text-muted-foreground">
                {active > 0
                  ? `${active} ${active === 1 ? "run is" : "runs are"} in flight. Cancel or wait for ${active === 1 ? "it" : "them"} before deleting.`
                  : "Removes the definition and its triggers. Past runs stay in the run history."}
              </p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              disabled={active > 0}
              title={active > 0 ? "Runs are in flight" : undefined}
              onClick={() => setDeleting(true)}
            >
              Delete
            </Button>
          </div>
        </RecordSection>
      </div>

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {pipeline.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The definition, its {pipeline.triggers.length} triggers and{" "}
              {pipeline.variables.length} variables are removed and nothing
              starts it again. Its {runs.length} past runs stay in the run
              history.
              {downstream.length > 0 &&
                ` ${downstream.map((p) => p.name).join(", ")} ${downstream.length === 1 ? "runs" : "run"} after this pipeline and will no longer be triggered by it.`}{" "}
              This cannot be undone in this session.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                deletePipeline(pipeline)
                onDeleted()
              }}
            >
              Delete pipeline
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function ToggleLine({
  id,
  label,
  hint,
  checked,
  onChange,
  className,
}: {
  id: string
  label: string
  hint: string
  checked: boolean
  onChange: (next: boolean) => void
  className?: string
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch
        id={id}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  )
}
