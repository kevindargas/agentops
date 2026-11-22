"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowRightIcon,
  KeyRoundIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  VariableIcon,
} from "lucide-react"
import { toast } from "sonner"

import { RecordSection } from "@/components/record/record-section"
import { CopyButton } from "@/components/shared/copy-button"
import { EmptyState } from "@/components/shared/empty-state"
import { RecordLink } from "@/components/shared/record-link"
import { StateBadge } from "@/components/shared/status-badge"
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  secretHealth,
  type CicdSecret,
  type Pipeline,
  type PipelineVariable,
} from "@/lib/data/cicd"
import { secretStore } from "../../store"
import { updatePipeline } from "../actions"

type Editing = { mode: "add" } | { mode: "edit"; key: string } | null

const scopeHint: Record<CicdSecret["scope"], string> = {
  Organization: "Every pipeline in the organization",
  Repository: "Every pipeline of this repository",
  Environment: "Jobs that target the environment",
}

/**
 * Variables defined on the pipeline, plus the organization, repository and
 * environment values it inherits (managed under Controls).
 */
export function VariablesTab({ pipeline }: { pipeline: Pipeline }) {
  const secrets = secretStore.use()
  const [editing, setEditing] = React.useState<Editing>(null)
  const [removing, setRemoving] = React.useState<string | null>(null)

  const inherited = secrets.filter(
    (s) =>
      s.scope === "Organization" ||
      s.usedByPipelineIds.includes(pipeline.id) ||
      (s.scope === "Repository" && s.scopeTargetId === pipeline.repoId)
  )
  const own = new Set(pipeline.variables.map((v) => v.key))
  const removingVar = pipeline.variables.find((v) => v.key === removing)

  function save(next: PipelineVariable, previousKey?: string) {
    const exists = previousKey !== undefined
    updatePipeline(
      pipeline,
      {
        variables: exists
          ? pipeline.variables.map((v) => (v.key === previousKey ? next : v))
          : [...pipeline.variables, next],
      },
      {
        action: exists ? "variable_updated" : "variable_added",
        summary: `${exists ? "Changed" : "Added"} variable ${next.key} on ${pipeline.name}`,
        after: next.secretId ? `secret ${next.secretId}` : next.value,
      }
    )
    toast.success(exists ? `${next.key} updated` : `${next.key} added`, {
      description: next.secretId
        ? "The value is read from the secret at run time and masked in logs."
        : "Available to every job from the next run.",
    })
    setEditing(null)
  }

  function remove(key: string) {
    updatePipeline(
      pipeline,
      { variables: pipeline.variables.filter((v) => v.key !== key) },
      {
        action: "variable_removed",
        summary: `Removed variable ${key} from ${pipeline.name}`,
      }
    )
    toast(`${key} removed`, {
      description: "Jobs that read it get an empty value from the next run.",
    })
    setRemoving(null)
  }

  return (
    <div className="flex flex-col gap-6">
      <RecordSection
        title="Pipeline variables"
        count={pipeline.variables.length}
        description="Exposed to every job as environment variables. A run can override plain values; secrets are never shown."
        action={
          <Button size="sm" onClick={() => setEditing({ mode: "add" })}>
            <PlusIcon /> Add variable
          </Button>
        }
        contentClassName="px-0"
      >
        {pipeline.variables.length === 0 ? (
          <EmptyState
            bare
            size="sm"
            icon={<VariableIcon />}
            title="No variables"
            description="Add a value or reference a secret to pass configuration to the jobs."
          />
        ) : (
          <div className="overflow-x-auto border-t">
            <table className="w-full min-w-[36rem] text-sm">
              <caption className="sr-only">
                Variables of {pipeline.name}
              </caption>
              <thead className="bg-muted/40 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-(--card-spacing) py-2 text-left font-medium">
                    Name
                  </th>
                  <th className="px-3 py-2 text-left font-medium">Value</th>
                  <th className="px-3 py-2 text-left font-medium">Source</th>
                  <th className="px-(--card-spacing) py-2 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pipeline.variables.map((v) => (
                  <tr key={v.key} className="group/row">
                    <td className="px-(--card-spacing) py-2.5 font-mono text-xs font-medium">
                      {v.key}
                    </td>
                    <td className="max-w-72 px-3 py-2.5">
                      {v.secretId ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                          <LockIcon className="size-3" />
                          <span aria-hidden>••••••••••••</span>
                          <span className="sr-only">Masked</span>
                        </span>
                      ) : (
                        <span className="flex min-w-0 items-center gap-1">
                          <span
                            className="truncate font-mono text-xs"
                            title={v.value}
                          >
                            {v.value || (
                              <span className="text-muted-foreground">
                                (empty)
                              </span>
                            )}
                          </span>
                          {v.value && (
                            <CopyButton
                              value={v.value}
                              className="shrink-0 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                            />
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {v.secretId ? (
                        <span className="inline-flex items-center gap-1.5">
                          <KeyRoundIcon className="size-3.5 text-muted-foreground" />
                          <RecordLink number={v.secretId} auto />
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Plain value
                        </span>
                      )}
                    </td>
                    <td className="px-(--card-spacing) py-1.5 text-right whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit ${v.key}`}
                        onClick={() => setEditing({ mode: "edit", key: v.key })}
                      >
                        <PencilIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${v.key}`}
                        onClick={() => setRemoving(v.key)}
                      >
                        <Trash2Icon />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </RecordSection>

      <RecordSection
        title="Inherited"
        count={inherited.length}
        description="Organization, repository and environment values this pipeline can read. A pipeline variable with the same name wins."
        action={
          <Button
            variant="ghost"
            size="sm"
            render={<Link href="/cicd/controls?tab=secrets" />}
          >
            Manage in Controls <ArrowRightIcon />
          </Button>
        }
        contentClassName="px-0"
      >
        {inherited.length === 0 ? (
          <EmptyState
            bare
            size="sm"
            icon={<KeyRoundIcon />}
            title="Nothing inherited"
            description="No organization or repository secret is shared with this pipeline."
          />
        ) : (
          <div className="overflow-x-auto border-t">
            <table className="w-full min-w-[40rem] text-sm">
              <caption className="sr-only">
                Secrets and variables inherited by {pipeline.name}
              </caption>
              <thead className="bg-muted/40 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-(--card-spacing) py-2 text-left font-medium">
                    Name
                  </th>
                  <th className="px-3 py-2 text-left font-medium">Type</th>
                  <th className="px-3 py-2 text-left font-medium">Scope</th>
                  <th className="px-3 py-2 text-left font-medium">State</th>
                  <th className="px-(--card-spacing) py-2 text-right font-medium">
                    Id
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {inherited.map((s) => (
                  <tr key={s.id}>
                    <td className="px-(--card-spacing) py-2.5">
                      <span className="font-mono text-xs font-medium">
                        {s.name}
                      </span>
                      {own.has(s.name) && (
                        <span className="ml-2 rounded-sm bg-info/10 px-1 text-3xs font-medium text-info-text">
                          overridden here
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        {s.kind === "secret" ? (
                          <LockIcon className="size-3" />
                        ) : (
                          <VariableIcon className="size-3" />
                        )}
                        {s.kind === "secret" ? "Secret" : "Variable"}
                      </span>
                    </td>
                    <td
                      className="px-3 py-2.5 text-xs"
                      title={scopeHint[s.scope]}
                    >
                      {s.scope}
                    </td>
                    <td className="px-3 py-2.5">
                      <StateBadge state={secretHealth(s)} size="sm" />
                    </td>
                    <td className="px-(--card-spacing) py-2.5 text-right">
                      <RecordLink number={s.id} auto muted />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </RecordSection>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent className="sm:max-w-md">
          {editing && (
            <VariableForm
              key={editing.mode === "edit" ? editing.key : "new"}
              pipeline={pipeline}
              secrets={secrets.filter((s) => s.kind === "secret")}
              initial={
                editing.mode === "edit"
                  ? pipeline.variables.find((v) => v.key === editing.key)
                  : undefined
              }
              onSave={save}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing}?</AlertDialogTitle>
            <AlertDialogDescription>
              Jobs that read {removing} get an empty value from the next run
              {removingVar?.secretId
                ? `. The secret ${removingVar.secretId} itself is not deleted.`
                : ". Runs in flight keep the value they started with."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => removing && remove(removing)}
            >
              Remove variable
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function VariableForm({
  pipeline,
  secrets,
  initial,
  onSave,
}: {
  pipeline: Pipeline
  secrets: CicdSecret[]
  initial?: PipelineVariable
  onSave: (next: PipelineVariable, previousKey?: string) => void
}) {
  const [key, setKey] = React.useState(initial?.key ?? "")
  const [type, setType] = React.useState<"plain" | "secret">(
    initial?.secretId ? "secret" : "plain"
  )
  const [value, setValue] = React.useState(
    initial?.secretId ? "" : (initial?.value ?? "")
  )
  const [secretId, setSecretId] = React.useState(
    initial?.secretId ?? secrets[0]?.id ?? ""
  )
  const [touched, setTouched] = React.useState(false)

  const keyError = !key
    ? "Enter a name."
    : !/^[A-Z_][A-Z0-9_]*$/.test(key)
      ? "Use capitals, digits and underscores, starting with a letter."
      : pipeline.variables.some((v) => v.key === key && v.key !== initial?.key)
        ? "This pipeline already has a variable with that name."
        : undefined
  const secret = secrets.find((s) => s.id === secretId)
  const secretError =
    type === "secret" && !secret ? "Choose a secret." : undefined
  const secretItems = secrets.map((s) => ({ value: s.id, label: s.name }))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (keyError || secretError) return
    onSave(
      type === "secret" && secret
        ? {
            key,
            value: `\${{ secrets.${secret.name} }}`,
            secretId: secret.id,
          }
        : { key, value },
      initial?.key
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{initial ? "Edit variable" : "Add variable"}</DialogTitle>
        <DialogDescription>
          Scoped to this pipeline. For a value shared across pipelines, add it
          under Controls instead.
        </DialogDescription>
      </DialogHeader>
      <Field data-invalid={touched && keyError ? true : undefined}>
        <FieldLabel htmlFor="var-key">Name</FieldLabel>
        <Input
          id="var-key"
          value={key}
          placeholder="LOG_LEVEL"
          aria-invalid={touched && keyError ? true : undefined}
          onChange={(e) =>
            setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))
          }
          className="font-mono text-xs"
        />
        {touched && keyError && <FieldError>{keyError}</FieldError>}
      </Field>
      <Field>
        <FieldLabel>Value comes from</FieldLabel>
        <ToggleGroup
          value={[type]}
          onValueChange={(v) => v[0] && setType(v[0] as "plain" | "secret")}
          aria-label="Value comes from"
          variant="outline"
          size="sm"
        >
          <ToggleGroupItem value="plain" className="gap-1.5 px-2.5 text-xs">
            <VariableIcon /> Plain value
          </ToggleGroupItem>
          <ToggleGroupItem value="secret" className="gap-1.5 px-2.5 text-xs">
            <LockIcon /> Secret
          </ToggleGroupItem>
        </ToggleGroup>
      </Field>
      {type === "plain" ? (
        <Field>
          <FieldLabel htmlFor="var-value">Value</FieldLabel>
          <Input
            id="var-value"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="font-mono text-xs"
          />
          <FieldDescription>
            Stored in the config file and visible in logs. Never put a
            credential here.
          </FieldDescription>
        </Field>
      ) : (
        <Field data-invalid={touched && secretError ? true : undefined}>
          <FieldLabel htmlFor="var-secret">Secret</FieldLabel>
          <Select
            value={secretId}
            onValueChange={(v) => v && setSecretId(String(v))}
            items={secretItems}
          >
            <SelectTrigger id="var-secret" className="w-full font-mono text-xs">
              <SelectValue placeholder="Choose a secret" />
            </SelectTrigger>
            <SelectContent>
              {secrets.map((s) => (
                <SelectItem
                  key={s.id}
                  value={s.id}
                  className="font-mono text-xs"
                >
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {touched && secretError ? (
            <FieldError>{secretError}</FieldError>
          ) : (
            <FieldDescription>
              {secret
                ? `${secret.scope} secret, ${secretHealth(secret).toLowerCase()}. Masked in logs.`
                : "The value is read at run time and masked in logs."}
            </FieldDescription>
          )}
        </Field>
      )}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>
          Cancel
        </DialogClose>
        <Button type="submit">
          {initial ? "Save variable" : "Add variable"}
        </Button>
      </DialogFooter>
    </form>
  )
}
