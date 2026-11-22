"use client"

import * as React from "react"
import { cn } from "cn"

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Pipeline, PipelineTrigger, Repository } from "@/lib/data/cicd"
import { describeCron, parseCron, timezones } from "@/lib/data/schedules"

export type TriggerKind = PipelineTrigger["kind"]

export const triggerKinds: TriggerKind[] = [
  "push",
  "pull_request",
  "tag",
  "schedule",
  "upstream",
  "manual",
]

export const triggerCopy: Record<
  TriggerKind,
  { title: string; description: string }
> = {
  push: {
    title: "Push",
    description: "Start a run when commits land on a matching branch.",
  },
  pull_request: {
    title: "Pull request",
    description: "Check every pull request that targets a matching branch.",
  },
  tag: {
    title: "Tag",
    description: "Start a run when a tag that matches the pattern is pushed.",
  },
  schedule: {
    title: "Schedule",
    description: "Run on a cron schedule against the default branch.",
  },
  upstream: {
    title: "Upstream pipeline",
    description: "Run after another pipeline succeeds on the default branch.",
  },
  manual: {
    title: "Manual dispatch",
    description: "Allow people to start a run by hand with their own inputs.",
  },
}

/** A sensible trigger of `kind` for a pipeline that has none yet. */
export function defaultTrigger(
  kind: TriggerKind,
  pipeline: Pick<Pipeline, "id" | "repoId">,
  repo: Repository | undefined,
  pipelines: Pipeline[]
): PipelineTrigger {
  const branch = repo?.defaultBranch ?? "main"
  switch (kind) {
    case "push":
      return { kind, branches: [branch] }
    case "pull_request":
      return { kind, branches: [branch] }
    case "tag":
      return { kind, pattern: "v*.*.*" }
    case "schedule":
      return { kind, cron: "0 2 * * *", timezone: "UTC" }
    case "manual":
      return { kind }
    case "upstream": {
      const others = pipelines.filter((p) => p.id !== pipeline.id)
      const upstream =
        others.find((p) => p.repoId === pipeline.repoId && p.kind === "CI") ??
        others.find((p) => p.repoId === pipeline.repoId) ??
        others[0]
      return { kind, pipelineId: upstream?.id ?? "" }
    }
  }
}

export function isValidCron(expr: string) {
  try {
    parseCron(expr)
    return true
  } catch {
    return false
  }
}

const splitList = (text: string) =>
  text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

/**
 * Text input that keeps its own draft and commits on blur or Enter, so a
 * store-backed value is not rewritten on every keystroke. An invalid draft
 * stays in the field with the error and is not committed.
 */
export function CommitInput({
  value,
  onCommit,
  validate,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string
  onCommit: (next: string) => void
  /** Return an error message to refuse the value. */
  validate?: (next: string) => string | undefined
}) {
  const [draft, setDraft] = React.useState(value)
  const [seen, setSeen] = React.useState(value)
  if (seen !== value) {
    setSeen(value)
    setDraft(value)
  }
  const error = draft !== value ? validate?.(draft) : undefined
  const commit = () => {
    if (draft === value) return
    if (validate?.(draft)) return
    onCommit(draft)
  }
  return (
    <>
      <Input
        {...props}
        value={draft}
        aria-invalid={error ? true : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            commit()
          }
          if (e.key === "Escape" && draft !== value) {
            e.stopPropagation()
            setDraft(value)
          }
        }}
        className={className}
      />
      {error && <p className="text-xs text-danger-text">{error}</p>}
    </>
  )
}

/**
 * Settings of one trigger. Used by the "New pipeline" flow and the Triggers
 * tab; `onChange` receives the whole next trigger.
 */
export function TriggerFields({
  trigger,
  onChange,
  pipelines,
  selfId,
  idPrefix,
  className,
}: {
  trigger: PipelineTrigger
  onChange: (next: PipelineTrigger) => void
  pipelines: Pipeline[]
  /** The pipeline being edited: it cannot be its own upstream. */
  selfId?: string
  idPrefix: string
  className?: string
}) {
  const id = `${idPrefix}-${trigger.kind}`
  const needList = (text: string) =>
    splitList(text).length ? undefined : "Enter at least one pattern."

  switch (trigger.kind) {
    case "manual":
      return null
    case "push":
      return (
        <div className={cn("grid gap-3 sm:grid-cols-2", className)}>
          <Field>
            <FieldLabel htmlFor={`${id}-branches`}>Branches</FieldLabel>
            <CommitInput
              id={`${id}-branches`}
              value={trigger.branches.join(", ")}
              validate={needList}
              onCommit={(text) =>
                onChange({ ...trigger, branches: splitList(text) })
              }
              className="font-mono text-xs"
            />
            <FieldDescription>
              Comma separated. Globs such as release/** are allowed.
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-paths`}>Path filter</FieldLabel>
            <CommitInput
              id={`${id}-paths`}
              value={trigger.paths?.join(", ") ?? ""}
              placeholder="Any path"
              onCommit={(text) => {
                const paths = splitList(text)
                onChange({
                  kind: "push",
                  branches: trigger.branches,
                  ...(paths.length ? { paths } : {}),
                })
              }}
              className="font-mono text-xs"
            />
            <FieldDescription>
              Leave empty to run on every change.
            </FieldDescription>
          </Field>
        </div>
      )
    case "pull_request":
      return (
        <Field className={className}>
          <FieldLabel htmlFor={`${id}-branches`}>Target branches</FieldLabel>
          <CommitInput
            id={`${id}-branches`}
            value={trigger.branches.join(", ")}
            validate={needList}
            onCommit={(text) =>
              onChange({ ...trigger, branches: splitList(text) })
            }
            className="font-mono text-xs sm:max-w-xs"
          />
        </Field>
      )
    case "tag":
      return (
        <Field className={className}>
          <FieldLabel htmlFor={`${id}-pattern`}>Tag pattern</FieldLabel>
          <CommitInput
            id={`${id}-pattern`}
            value={trigger.pattern}
            validate={(t) => (t.trim() ? undefined : "Enter a pattern.")}
            onCommit={(text) => onChange({ ...trigger, pattern: text.trim() })}
            className="font-mono text-xs sm:max-w-xs"
          />
        </Field>
      )
    case "schedule": {
      const zones = timezones.map((z) => ({ value: z, label: z }))
      return (
        <div className={cn("grid gap-3 sm:grid-cols-2", className)}>
          <Field>
            <FieldLabel htmlFor={`${id}-cron`}>Cron expression</FieldLabel>
            <CommitInput
              id={`${id}-cron`}
              value={trigger.cron}
              validate={(t) =>
                isValidCron(t.trim())
                  ? undefined
                  : "Five fields: minute hour day-of-month month day-of-week."
              }
              onCommit={(text) => onChange({ ...trigger, cron: text.trim() })}
              className="font-mono text-xs"
            />
            <FieldDescription>{describeCron(trigger.cron)}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-tz`}>Timezone</FieldLabel>
            <Select
              value={trigger.timezone}
              onValueChange={(v) =>
                v && onChange({ ...trigger, timezone: String(v) })
              }
              items={zones}
            >
              <SelectTrigger id={`${id}-tz`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {zones.map((z) => (
                  <SelectItem key={z.value} value={z.value}>
                    {z.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      )
    }
    case "upstream": {
      const options = pipelines
        .filter((p) => p.id !== selfId)
        .map((p) => ({ value: p.id, label: p.name }))
      return (
        <Field className={className}>
          <FieldLabel htmlFor={`${id}-pipeline`}>Run after</FieldLabel>
          <Select
            value={trigger.pipelineId}
            onValueChange={(v) =>
              v && onChange({ ...trigger, pipelineId: String(v) })
            }
            items={options}
          >
            <SelectTrigger id={`${id}-pipeline`} className="w-full sm:max-w-xs">
              <SelectValue placeholder="Choose a pipeline" />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>
            Starts when the upstream run succeeds on its default branch.
          </FieldDescription>
        </Field>
      )
    }
  }
}
