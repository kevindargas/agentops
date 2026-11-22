"use client"

import * as React from "react"
import { cn } from "cn"
import { Trash2Icon } from "lucide-react"

import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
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
import type { PipelineJobDef, PipelineStageDef } from "@/lib/data/cicd"
import { JobKindIcon, formatSeconds, jobKindLabel } from "../../kit"
import { runnerPoolStore } from "../../store"
import { locate, needCandidates, removeBlocked } from "./config-edit"

/**
 * Edit one job of the draft. Changes are applied to the draft with "Apply";
 * nothing reaches the pipeline until the draft is saved.
 */
export function JobEditorSheet({
  stages,
  jobId,
  onClose,
  onApply,
  onRemove,
}: {
  stages: PipelineStageDef[]
  jobId: string | null
  onClose: () => void
  onApply: (jobId: string, patch: Partial<PipelineJobDef>) => void
  onRemove: (jobId: string) => void
}) {
  const at = jobId ? locate(stages, jobId) : undefined
  return (
    <Sheet open={Boolean(at)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className={cn(sheetWidths.detail, "flex flex-col gap-0 p-0")}
      >
        {at && (
          <JobForm
            key={at.job.id}
            stages={stages}
            job={at.job}
            stageName={stages[at.stageIndex].name}
            onApply={(patch) => {
              onApply(at.job.id, patch)
              onClose()
            }}
            onRemove={() => {
              onRemove(at.job.id)
              onClose()
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function JobForm({
  stages,
  job,
  stageName,
  onApply,
  onRemove,
}: {
  stages: PipelineStageDef[]
  job: PipelineJobDef
  stageName: string
  onApply: (patch: Partial<PipelineJobDef>) => void
  onRemove: () => void
}) {
  const pools = runnerPoolStore.use()
  const [name, setName] = React.useState(job.name)
  const [runsOn, setRunsOn] = React.useState(job.runsOn)
  const [timeout, setTimeoutMin] = React.useState(String(job.timeoutMin))
  const [needs, setNeeds] = React.useState(job.needs)
  const [manual, setManual] = React.useState(Boolean(job.manual))
  const [allowFailure, setAllowFailure] = React.useState(
    Boolean(job.allowFailure)
  )
  const [defaultOnly, setDefaultOnly] = React.useState(
    Boolean(job.defaultBranchOnly)
  )

  const candidates = needCandidates(stages, job.id)
  const timeoutMin = Number(timeout)
  const timeoutError =
    !Number.isInteger(timeoutMin) || timeoutMin < 1 || timeoutMin > 1440
      ? "Enter whole minutes between 1 and 1440."
      : undefined
  const nameError = name.trim() ? undefined : "Give the job a name."
  const tight =
    !timeoutError && !manual && timeoutMin * 60 < job.typicalSec * 1.2
  const isGate = job.kind === "approval"
  const blockedRemove = removeBlocked(stages)

  const patch: Partial<PipelineJobDef> = {
    name: name.trim(),
    runsOn,
    timeoutMin,
    needs,
    manual: manual || undefined,
    allowFailure: allowFailure || undefined,
    defaultBranchOnly: defaultOnly || undefined,
  }
  const dirty =
    patch.name !== job.name ||
    runsOn !== job.runsOn ||
    timeoutMin !== job.timeoutMin ||
    [...needs].sort().join() !== [...job.needs].sort().join() ||
    manual !== Boolean(job.manual) ||
    allowFailure !== Boolean(job.allowFailure) ||
    defaultOnly !== Boolean(job.defaultBranchOnly)

  const poolItems = pools.map((p) => ({
    value: p.labels[0],
    label: p.labels[0],
  }))
  if (!poolItems.some((p) => p.value === runsOn))
    poolItems.push({ value: runsOn, label: runsOn })
  const pool = pools.find((p) => p.labels[0] === runsOn)

  return (
    <>
      <SheetHeader className="border-b px-6 py-5">
        <SheetTitle className="flex items-center gap-2">
          <JobKindIcon
            kind={job.kind}
            className="size-4 text-muted-foreground"
          />
          Edit job
        </SheetTitle>
        <SheetDescription>
          <span className="font-mono">{job.id}</span> · {jobKindLabel(job.kind)}{" "}
          · {stageName} stage
        </SheetDescription>
      </SheetHeader>
      <SheetBody className="flex flex-col gap-5">
        <Field data-invalid={nameError ? true : undefined}>
          <FieldLabel htmlFor="job-name">Name</FieldLabel>
          <Input
            id="job-name"
            value={name}
            aria-invalid={nameError ? true : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {nameError && <FieldError>{nameError}</FieldError>}
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="job-runner">Runner label</FieldLabel>
            <Select
              value={runsOn}
              onValueChange={(v) => v && setRunsOn(String(v))}
              items={poolItems}
            >
              <SelectTrigger
                id="job-runner"
                className="w-full font-mono text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {poolItems.map((p) => (
                  <SelectItem
                    key={p.value}
                    value={p.value}
                    className="font-mono text-xs"
                  >
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              {pool
                ? `${pool.name}: ${pool.vcpu} vCPU, ${pool.ramGb} GB${pool.gpu ? `, ${pool.gpu}` : ""}`
                : "No pool serves this label."}
            </FieldDescription>
          </Field>
          <Field data-invalid={timeoutError ? true : undefined}>
            <FieldLabel htmlFor="job-timeout">Timeout (minutes)</FieldLabel>
            <Input
              id="job-timeout"
              inputMode="numeric"
              value={timeout}
              aria-invalid={timeoutError ? true : undefined}
              onChange={(e) => setTimeoutMin(e.target.value.replace(/\D/g, ""))}
              className="tabular-nums"
            />
            {timeoutError ? (
              <FieldError>{timeoutError}</FieldError>
            ) : (
              <FieldDescription
                className={tight ? "text-warning-text" : undefined}
              >
                {job.typicalSec > 0
                  ? tight
                    ? `Too tight: the job typically takes ${formatSeconds(job.typicalSec)}.`
                    : `Typically takes ${formatSeconds(job.typicalSec)}.`
                  : "How long the run waits here before it is canceled."}
              </FieldDescription>
            )}
          </Field>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Needs</legend>
          {candidates.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
              This is the first job of the pipeline, so it starts with the run.
            </p>
          ) : (
            <div className="grid gap-x-4 gap-y-0.5 rounded-lg border p-1.5 sm:grid-cols-2">
              {candidates.map((c) => {
                const checked = needs.includes(c.id)
                return (
                  <label
                    key={c.id}
                    className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-sm hover:bg-muted/60"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(on) =>
                        setNeeds((list) =>
                          on ? [...list, c.id] : list.filter((n) => n !== c.id)
                        )
                      }
                    />
                    <JobKindIcon
                      kind={c.kind}
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                    <span className="truncate">{c.name}</span>
                  </label>
                )
              })}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {needs.length
              ? "The job starts when every checked job has succeeded."
              : "With nothing checked the job starts as soon as the run does."}{" "}
            Only jobs defined before this one can be needed.
          </p>
        </fieldset>

        <div className="divide-y rounded-lg border">
          <ToggleRow
            id="job-manual"
            label="Manual approval gate"
            hint={
              isGate
                ? "Approval jobs always wait for a decision."
                : "The run stops here as Waiting approval until an approver lets it through."
            }
            checked={manual}
            disabled={isGate}
            onChange={setManual}
          />
          <ToggleRow
            id="job-allow-failure"
            label="Allow failure"
            hint="A failure is reported but does not fail the run or block the jobs that need this one."
            checked={allowFailure}
            disabled={isGate}
            onChange={setAllowFailure}
          />
          <ToggleRow
            id="job-default-only"
            label="Default branch and tags only"
            hint="Skipped on pull requests and feature branches."
            checked={defaultOnly}
            onChange={setDefaultOnly}
          />
        </div>
      </SheetBody>
      <SheetFooterActions
        tertiary={
          <Button
            variant="ghost"
            className="text-danger-text hover:text-danger-text"
            disabled={Boolean(blockedRemove)}
            title={blockedRemove}
            onClick={onRemove}
          >
            <Trash2Icon /> Remove job
          </Button>
        }
        primary={
          <Button
            disabled={!dirty || Boolean(timeoutError || nameError)}
            onClick={() => onApply(patch)}
          >
            Apply to draft
          </Button>
        }
      />
    </>
  )
}

function ToggleRow({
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
    <div className="flex items-start justify-between gap-4 px-3 py-2.5">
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
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
  )
}
