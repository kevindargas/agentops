"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  CheckIcon,
  KeyRoundIcon,
  RefreshCwIcon,
  Trash2Icon,
  VariableIcon,
} from "lucide-react"
import { toast } from "sonner"

import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
import { StateBadge } from "@/components/shared/status-badge"
import { UserChip } from "@/components/shared/user-chip"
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
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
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
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  secretHealth,
  type CicdSecret,
  type Pipeline,
  type SecretScope,
} from "@/lib/data/cicd"
import { currentUser } from "@/lib/data/users"
import { formatDate } from "@/lib/format"

import { engineNow, logCicd } from "../engine"
import { TimeAgo } from "../kit"
import {
  environmentStore,
  pipelineStore,
  repoStore,
  secretStore,
} from "../store"
import { addDays, secretTarget, slug } from "./shared"

const scopeItems: { value: SecretScope; label: string }[] = [
  { value: "Organization", label: "Organization" },
  { value: "Repository", label: "Repository" },
  { value: "Environment", label: "Environment" },
]

const expiryItems = [
  { value: "0", label: "No expiry" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "180 days" },
  { value: "365", label: "1 year" },
]

export function usedByPipelines(secret: CicdSecret, pipelines: Pipeline[]) {
  return secret.usedByPipelineIds
    .map((id) => pipelines.find((p) => p.id === id))
    .filter((p): p is Pipeline => Boolean(p))
}

/** Name of the repository or environment a secret is scoped to. */
export function scopeTargetName(secret: Pick<CicdSecret, "scopeTargetId">) {
  const id = secret.scopeTargetId
  if (!id) return undefined
  return (
    repoStore.get().find((r) => r.id === id)?.fullName ??
    environmentStore.get().find((e) => e.id === id)?.name ??
    id
  )
}

function PipelineList({ pipelines }: { pipelines: Pipeline[] }) {
  if (!pipelines.length) return null
  return (
    <ul className="max-h-40 divide-y overflow-y-auto rounded-lg border text-sm">
      {pipelines.map((p) => (
        <li key={p.id}>
          <Link
            href={`/cicd/pipelines/${p.id}`}
            className="flex items-center justify-between gap-3 px-3 py-1.5 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
          >
            <span className="truncate">{p.name}</span>
            <span className="shrink-0 font-mono text-2xs text-muted-foreground">
              {p.file}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/* -------------------------------------------------------------------------- */
/* Rotate                                                                      */
/* -------------------------------------------------------------------------- */

export function RotateSecretDialog({
  secret,
  onOpenChange,
}: {
  secret: CicdSecret | null
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={secret !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {secret && (
          <RotateForm
            key={secret.id}
            secret={secret}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RotateForm({
  secret,
  onClose,
}: {
  secret: CicdSecret
  onClose: () => void
}) {
  const pipelines = usedByPipelines(secret, pipelineStore.use())
  const [value, setValue] = React.useState("")
  const [days, setDays] = React.useState(secret.expiresAt ? "90" : "0")
  const valid = value.trim().length >= 8

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const now = engineNow()
    const expiresAt = days === "0" ? undefined : addDays(now, Number(days))
    secretStore.patch(secret.id, (s) => ({
      ...s,
      lastRotated: now.toISOString(),
      rotatedById: currentUser.id,
      expiresAt,
    }))
    logCicd({
      action: "cicd.secret.rotated",
      target: secretTarget(secret),
      summary: `Rotated ${secret.name}`,
      before: `Rotated ${formatDate(secret.lastRotated)}`,
      after: expiresAt ? `Expires ${formatDate(expiresAt)}` : "No expiry",
    })
    toast.success(`${secret.name} rotated`, {
      description: `${pipelines.length} pipeline${pipelines.length === 1 ? "" : "s"} read the new value from the next run. ${expiresAt ? `Expires ${formatDate(expiresAt)}.` : "No expiry set."}`,
    })
    onClose()
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader>
        <DialogTitle>
          Rotate <span className="font-mono">{secret.name}</span>
        </DialogTitle>
        <DialogDescription>
          The old value stops working for new runs as soon as you save. Runs
          already in flight keep the value they started with.
        </DialogDescription>
      </DialogHeader>

      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <Field>
            <FieldLabel htmlFor="rotate-value">New value</FieldLabel>
            <Input
              id="rotate-value"
              type="password"
              autoComplete="off"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Paste the new secret"
              className="font-mono"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="rotate-expiry">Expires in</FieldLabel>
            <Select
              items={expiryItems}
              value={days}
              onValueChange={(v) => v && setDays(String(v))}
            >
              <SelectTrigger id="rotate-expiry" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {expiryItems.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <FieldDescription className="-mt-2">
          Write-only: the value is stored encrypted and never shown again. At
          least 8 characters.
        </FieldDescription>
        <div className="space-y-2">
          <p className="text-sm font-medium">
            {pipelines.length
              ? `${pipelines.length} pipeline${pipelines.length === 1 ? "" : "s"} pick up the new value`
              : "No pipeline reads this secret"}
          </p>
          <PipelineList pipelines={pipelines} />
        </div>
      </FieldGroup>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid}>
          <RefreshCwIcon /> Rotate secret
        </Button>
      </DialogFooter>
    </form>
  )
}

/* -------------------------------------------------------------------------- */
/* Delete                                                                      */
/* -------------------------------------------------------------------------- */

export function DeleteSecretDialog({
  secret,
  onOpenChange,
  onDeleted,
}: {
  secret: CicdSecret | null
  onOpenChange: (open: boolean) => void
  onDeleted?: (id: string) => void
}) {
  const all = pipelineStore.use()
  const pipelines = secret ? usedByPipelines(secret, all) : []
  const what = secret?.kind === "variable" ? "variable" : "secret"
  return (
    <AlertDialog open={secret !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Delete <span className="font-mono">{secret?.name}</span>?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {pipelines.length
              ? `${pipelines.length} pipeline${pipelines.length === 1 ? " reads" : "s read"} this ${what}. Their next run fails at the first step that needs it. This cannot be undone${what === "secret" ? "; the value is not recoverable" : ""}.`
              : `No pipeline reads this ${what}, so nothing breaks. This cannot be undone.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <PipelineList pipelines={pipelines} />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (!secret) return
              secretStore.remove(secret.id)
              logCicd({
                action: `cicd.${what}.deleted`,
                target: {
                  ...secretTarget(secret),
                  href: "/cicd/controls?tab=secrets",
                },
                summary: `Deleted ${secret.name}`,
                before: `${secret.scope} ${what}, used by ${pipelines.length} pipelines`,
              })
              toast.success(`${secret.name} deleted`, {
                description: pipelines.length
                  ? `${pipelines.length} pipeline${pipelines.length === 1 ? "" : "s"} will fail until it is replaced.`
                  : `The ${what} was not in use.`,
              })
              onDeleted?.(secret.id)
              onOpenChange(false)
            }}
          >
            <Trash2Icon /> Delete {what}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/* -------------------------------------------------------------------------- */
/* Create and edit                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Create or edit a secret or variable. `secret` is the record to edit,
 * `"new"` opens a blank form, `null` closes the sheet. A secret's value can
 * be set here once; after that it is replaced through Rotate, never read.
 */
export function SecretSheet({
  secret,
  onOpenChange,
  onRotate,
  onDelete,
}: {
  secret: CicdSecret | "new" | null
  onOpenChange: (open: boolean) => void
  onRotate: (id: string) => void
  onDelete: (id: string) => void
}) {
  return (
    <Sheet open={secret !== null} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(sheetWidths.detail, "flex flex-col gap-0 p-0")}
      >
        {secret && (
          <SecretForm
            key={secret === "new" ? "new" : secret.id}
            secret={secret === "new" ? null : secret}
            onClose={() => onOpenChange(false)}
            onRotate={onRotate}
            onDelete={onDelete}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function SecretForm({
  secret,
  onClose,
  onRotate,
  onDelete,
}: {
  secret: CicdSecret | null
  onClose: () => void
  onRotate: (id: string) => void
  onDelete: (id: string) => void
}) {
  const repos = repoStore.use()
  const environments = environmentStore.use()
  const pipelines = pipelineStore.use()
  const all = secretStore.use()
  const create = secret === null
  const formId = React.useId()

  const [kind, setKind] = React.useState<CicdSecret["kind"]>(
    secret?.kind ?? "secret"
  )
  const [name, setName] = React.useState(secret?.name ?? "")
  const [scope, setScope] = React.useState<SecretScope>(
    secret?.scope ?? "Organization"
  )
  const [targetId, setTargetId] = React.useState(secret?.scopeTargetId ?? "")
  const [value, setValue] = React.useState(secret?.value ?? "")
  const [isProtected, setProtected] = React.useState(secret?.protected ?? true)
  const [days, setDays] = React.useState("90")
  const [description, setDescription] = React.useState(
    secret?.description ?? ""
  )

  const targetItems =
    scope === "Repository"
      ? repos.map((r) => ({ value: r.id, label: r.fullName }))
      : scope === "Environment"
        ? environments.map((e) => ({ value: e.id, label: e.name }))
        : []
  const cleanName = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
  const clash = all.some(
    (s) =>
      s.id !== secret?.id &&
      s.name === cleanName &&
      s.scope === scope &&
      (s.scopeTargetId ?? "") === (scope === "Organization" ? "" : targetId)
  )
  const needsValue = create || kind === "variable"
  const valid =
    cleanName.length >= 3 &&
    !clash &&
    (scope === "Organization" ||
      targetItems.some((t) => t.value === targetId)) &&
    (!needsValue || value.trim().length >= (kind === "secret" ? 8 : 1))

  const users = secret ? usedByPipelines(secret, pipelines) : []
  const health = secret ? secretHealth(secret) : "Valid"

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const now = engineNow()
    const scopeTargetId = scope === "Organization" ? undefined : targetId
    if (create) {
      const id = `sec-${kind === "variable" ? "var-" : ""}${slug(cleanName)}`
      const unique = all.some((s) => s.id === id)
        ? `${id}-${all.length + 1}`
        : id
      const next: CicdSecret = {
        id: unique,
        name: cleanName,
        kind,
        scope,
        scopeTargetId,
        value: kind === "variable" ? value.trim() : undefined,
        masked: kind === "secret",
        protected: isProtected,
        lastRotated: now.toISOString(),
        expiresAt:
          kind === "secret" && days !== "0"
            ? addDays(now, Number(days))
            : undefined,
        rotatedById: currentUser.id,
        usedByPipelineIds: [],
        description: description.trim(),
      }
      secretStore.add(next, "start")
      logCicd({
        action: `cicd.${kind}.created`,
        target: secretTarget(next),
        summary: `Created ${scope.toLowerCase()} ${kind} ${cleanName}`,
        after: scope,
      })
      toast.success(`${cleanName} created`, {
        description:
          kind === "secret"
            ? `${scope} secret${next.expiresAt ? `, expires ${formatDate(next.expiresAt)}` : ""}. No pipeline reads it yet.`
            : `${scope} variable set to ${value.trim()}.`,
      })
    } else {
      const changes: string[] = []
      if (secret.name !== cleanName) changes.push(`renamed to ${cleanName}`)
      if (secret.scope !== scope || secret.scopeTargetId !== scopeTargetId)
        changes.push(`scope ${scope.toLowerCase()}`)
      if (secret.protected !== isProtected)
        changes.push(isProtected ? "now protected" : "no longer protected")
      if (kind === "variable" && secret.value !== value.trim())
        changes.push(`value ${value.trim()}`)
      if (secret.description !== description.trim())
        changes.push("description updated")
      if (!changes.length) {
        toast(`${secret.name} unchanged`)
        onClose()
        return
      }
      secretStore.patch(secret.id, {
        name: cleanName,
        scope,
        scopeTargetId,
        protected: isProtected,
        description: description.trim(),
        ...(kind === "variable"
          ? { value: value.trim(), lastRotated: now.toISOString() }
          : {}),
      })
      logCicd({
        action: `cicd.${kind}.updated`,
        target: secretTarget({ ...secret, name: cleanName }),
        summary: `Updated ${secret.name}: ${changes.join(", ")}`,
      })
      toast.success(`${cleanName} saved`, { description: changes.join(" · ") })
    }
    onClose()
  }

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5">
        {create ? (
          <>
            <SheetTitle className="text-lg leading-tight">
              New {kind}
            </SheetTitle>
            <SheetDescription>
              Secrets are encrypted and masked in logs. Variables are plain
              configuration anyone with read access can see.
            </SheetDescription>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 pr-8">
              {kind === "secret" && <StateBadge state={health} />}
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                {kind === "secret" ? (
                  <KeyRoundIcon className="size-3" />
                ) : (
                  <VariableIcon className="size-3" />
                )}
                {secret.scope} {kind}
              </span>
            </div>
            <SheetTitle className="font-mono text-lg leading-tight break-all">
              {secret.name}
            </SheetTitle>
            <SheetDescription className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              {kind === "secret" ? "Rotated" : "Changed"}{" "}
              <TimeAgo iso={secret.lastRotated} /> by{" "}
              <UserChip userId={secret.rotatedById} size="xs" />
              {secret.expiresAt && (
                <span>· expires {formatDate(secret.expiresAt)}</span>
              )}
            </SheetDescription>
          </>
        )}
      </SheetHeader>

      <SheetBody>
        <form id={formId} onSubmit={submit}>
          <FieldGroup>
            {create && (
              <Field>
                <FieldLabel>Kind</FieldLabel>
                <ToggleGroup
                  value={[kind]}
                  onValueChange={(v) => {
                    const next = v[0] as CicdSecret["kind"] | undefined
                    if (next) setKind(next)
                  }}
                  variant="outline"
                  size="sm"
                  aria-label="Kind"
                >
                  <ToggleGroupItem value="secret">
                    <KeyRoundIcon /> Secret
                  </ToggleGroupItem>
                  <ToggleGroupItem value="variable">
                    <VariableIcon /> Variable
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor={`${formId}-name`}>Name</FieldLabel>
              <Input
                id={`${formId}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="REGISTRY_TOKEN"
                className="font-mono"
                aria-invalid={clash || undefined}
              />
              <FieldDescription>
                {clash
                  ? `${cleanName} already exists in this scope.`
                  : name && cleanName !== name
                    ? `Saved as ${cleanName}.`
                    : "Upper case letters, digits and underscores."}
              </FieldDescription>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={`${formId}-scope`}>Scope</FieldLabel>
                <Select
                  items={scopeItems}
                  value={scope}
                  onValueChange={(v) => {
                    if (!v) return
                    setScope(v as SecretScope)
                    setTargetId("")
                  }}
                >
                  <SelectTrigger id={`${formId}-scope`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {scopeItems.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {scope !== "Organization" && (
                <Field>
                  <FieldLabel htmlFor={`${formId}-target`}>{scope}</FieldLabel>
                  <Select
                    items={targetItems}
                    value={targetId}
                    onValueChange={(v) => setTargetId(String(v ?? ""))}
                  >
                    <SelectTrigger id={`${formId}-target`} className="w-full">
                      <SelectValue
                        placeholder={`Choose ${scope.toLowerCase()}`}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {targetItems.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>

            {kind === "variable" ? (
              <Field>
                <FieldLabel htmlFor={`${formId}-value`}>Value</FieldLabel>
                <Input
                  id={`${formId}-value`}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="font-mono"
                />
              </Field>
            ) : create ? (
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
                <Field>
                  <FieldLabel htmlFor={`${formId}-value`}>Value</FieldLabel>
                  <Input
                    id={`${formId}-value`}
                    type="password"
                    autoComplete="off"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="At least 8 characters"
                    className="font-mono"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${formId}-expiry`}>
                    Expires in
                  </FieldLabel>
                  <Select
                    items={expiryItems}
                    value={days}
                    onValueChange={(v) => v && setDays(String(v))}
                  >
                    <SelectTrigger id={`${formId}-expiry`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {expiryItems.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            ) : (
              <Field>
                <FieldLabel>Value</FieldLabel>
                <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2">
                  <span
                    aria-label="Hidden value"
                    className="font-mono text-sm tracking-widest text-muted-foreground"
                  >
                    ••••••••••••
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => onRotate(secret.id)}
                  >
                    <RefreshCwIcon /> Rotate
                  </Button>
                </div>
                <FieldDescription>
                  Write-only. Nobody can read a stored secret; rotate it to
                  replace the value.
                </FieldDescription>
              </Field>
            )}

            <Field orientation="horizontal">
              <div className="flex-1 space-y-0.5">
                <FieldLabel htmlFor={`${formId}-protected`}>
                  Protected
                </FieldLabel>
                <FieldDescription>
                  Only exposed to runs on protected branches and to protected
                  environments.
                </FieldDescription>
              </div>
              <Switch
                id={`${formId}-protected`}
                checked={isProtected}
                onCheckedChange={(v) => setProtected(v)}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor={`${formId}-description`}>
                Description
              </FieldLabel>
              <Textarea
                id={`${formId}-description`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="What it is for and who issues it."
              />
            </Field>

            {!create && (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  {users.length
                    ? `Used by ${users.length} pipeline${users.length === 1 ? "" : "s"}`
                    : "Not used by any pipeline"}
                </p>
                <PipelineList pipelines={users} />
              </div>
            )}
          </FieldGroup>
        </form>
      </SheetBody>

      <SheetFooterActions
        tertiary={
          !create && (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={() => onDelete(secret.id)}
            >
              <Trash2Icon /> Delete
            </Button>
          )
        }
        primary={
          <Button type="submit" form={formId} disabled={!valid}>
            <CheckIcon /> {create ? `Create ${kind}` : "Save changes"}
          </Button>
        }
      />
    </>
  )
}
