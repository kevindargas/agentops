"use client"

import * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import {
  CheckIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  MinusIcon,
  PlusIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Eyebrow } from "@/components/shared/eyebrow"
import {
  SheetBody,
  SheetFooterActions,
  sheetWidths,
} from "@/components/shared/sheet-frame"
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
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import {
  pipelinesForRepo,
  type BranchProtection,
  type Repository,
} from "@/lib/data/cicd"

import { logCicd } from "../engine"
import { BranchChip, ProviderIcon } from "../kit"
import { pipelineStore, repoStore } from "../store"
import {
  availableChecks,
  protectionLevel,
  protectionRules,
  protectionTone,
  repoTarget,
} from "./shared"

/** Branch protection editor, opened through `?repo=`. */
export function BranchSheet({
  repo,
  onOpenChange,
}: {
  repo: Repository | null
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet open={repo !== null} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(sheetWidths.editor, "flex flex-col gap-0 p-0")}
      >
        {repo && (
          <BranchForm
            key={repo.id}
            repo={repo}
            onClose={() => onOpenChange(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

type BoolKey =
  | "requireCodeOwners"
  | "dismissStaleReviews"
  | "signedCommits"
  | "linearHistory"
  | "enforceAdmins"
  | "allowForcePush"

const switches: { key: BoolKey; label: string; hint: string }[] = [
  {
    key: "requireCodeOwners",
    label: "Require review from code owners",
    hint: "A matching CODEOWNERS entry must approve.",
  },
  {
    key: "dismissStaleReviews",
    label: "Dismiss stale approvals",
    hint: "New commits reset earlier approvals.",
  },
  {
    key: "signedCommits",
    label: "Require signed commits",
    hint: "Commits without a verified signature are rejected.",
  },
  {
    key: "linearHistory",
    label: "Require linear history",
    hint: "Only squash or rebase merges.",
  },
  {
    key: "enforceAdmins",
    label: "Include administrators",
    hint: "Nobody can bypass these rules.",
  },
  {
    key: "allowForcePush",
    label: "Allow force pushes",
    hint: "History can be rewritten. Leave off for a protected branch.",
  },
]

function describeChanges(prev: BranchProtection, next: BranchProtection) {
  const out: string[] = []
  if (prev.requiredReviews !== next.requiredReviews)
    out.push(`reviews ${prev.requiredReviews} to ${next.requiredReviews}`)
  const added = next.requiredChecks.filter(
    (c) => !prev.requiredChecks.includes(c)
  )
  const removed = prev.requiredChecks.filter(
    (c) => !next.requiredChecks.includes(c)
  )
  if (added.length)
    out.push(`+${added.length} check${added.length === 1 ? "" : "s"}`)
  if (removed.length)
    out.push(`-${removed.length} check${removed.length === 1 ? "" : "s"}`)
  for (const s of switches)
    if (prev[s.key] !== next[s.key])
      out.push(`${s.label.toLowerCase()} ${next[s.key] ? "on" : "off"}`)
  return out
}

function BranchForm({
  repo,
  onClose,
}: {
  repo: Repository
  onClose: () => void
}) {
  const pipelines = pipelineStore.use()
  const [draft, setDraft] = React.useState<BranchProtection>(
    repo.branchProtection
  )
  const [confirm, setConfirm] = React.useState(false)

  const available = availableChecks(repo.id, pipelines)
  const orphaned = draft.requiredChecks.filter(
    (c) => !available.some((a) => a.name === c)
  )
  const level = protectionLevel(draft)
  const savedLevel = protectionLevel(repo.branchProtection)
  const changes = describeChanges(repo.branchProtection, draft)
  const rules = protectionRules(draft)
  const repoPipelines = pipelinesForRepo(repo.id, pipelines)

  const toggleCheck = (name: string, on: boolean) =>
    setDraft((d) => ({
      ...d,
      requiredChecks: on
        ? [...d.requiredChecks, name]
        : d.requiredChecks.filter((c) => c !== name),
    }))

  const save = () => {
    repoStore.patch(repo.id, (r) => ({ ...r, branchProtection: draft }))
    logCicd({
      action: "cicd.branch-protection.changed",
      target: repoTarget(repo),
      summary: `${repo.fullName}: ${changes.join(", ")}`,
      before: savedLevel,
      after: level,
    })
    const message = `${repo.name} branch protection saved`
    const description = `${changes.join(" · ")}. ${draft.branch} is ${level.toLowerCase()}.`
    if (level === "Protected" || level === savedLevel)
      toast.success(message, { description })
    else toast.warning(message, { description })
    setConfirm(false)
    onClose()
  }

  return (
    <>
      <SheetHeader className="gap-3 border-b px-6 py-5">
        <div className="flex flex-wrap items-center gap-2 pr-8">
          <StateBadge state={level} tone={protectionTone[level]} />
          <BranchChip branch={draft.branch} />
          {level !== savedLevel && (
            <span className="text-xs text-muted-foreground">
              was {savedLevel.toLowerCase()}
            </span>
          )}
        </div>
        <SheetTitle className="flex items-center gap-2 font-mono text-lg leading-tight">
          <ProviderIcon provider={repo.provider} className="size-4.5" />
          <span className="truncate">{repo.fullName}</span>
        </SheetTitle>
        <SheetDescription>{repo.description}</SheetDescription>
      </SheetHeader>

      <SheetBody>
        <div className="flex flex-col gap-6">
          <ul className="grid gap-x-4 gap-y-1.5 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
            {rules.map((r) => (
              <li
                key={r.id}
                className={cn(
                  "flex items-center gap-2 text-sm",
                  !r.met && "text-muted-foreground"
                )}
              >
                {r.met ? (
                  <CircleCheckIcon className="size-4 shrink-0 text-success-text" />
                ) : (
                  <CircleDashedIcon className="size-4 shrink-0 text-warning-text" />
                )}
                {r.label}
              </li>
            ))}
          </ul>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Eyebrow as="h3">Pull request reviews</Eyebrow>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Approvals needed before a pull request can merge.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg border p-0.5">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Fewer reviews"
                  disabled={draft.requiredReviews <= 0}
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      requiredReviews: d.requiredReviews - 1,
                    }))
                  }
                >
                  <MinusIcon />
                </Button>
                <span
                  aria-live="polite"
                  className="w-6 text-center text-sm font-semibold tabular-nums"
                >
                  {draft.requiredReviews}
                </span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="More reviews"
                  disabled={draft.requiredReviews >= 6}
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      requiredReviews: d.requiredReviews + 1,
                    }))
                  }
                >
                  <PlusIcon />
                </Button>
              </div>
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Eyebrow as="h3">Required status checks</Eyebrow>
              <span className="text-xs text-muted-foreground tabular-nums">
                {draft.requiredChecks.length} of{" "}
                {Math.max(available.length, draft.requiredChecks.length)}{" "}
                required
              </span>
            </div>
            {available.length === 0 && orphaned.length === 0 ? (
              <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
                This repository has no pipeline that runs before a merge, so
                there is nothing to require.{" "}
                <Link
                  href="/cicd/pipelines"
                  className="text-foreground underline underline-offset-4"
                >
                  Pipelines
                </Link>
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {available.map((c) => {
                  const id = `${repo.id}-check-${c.name}`
                  return (
                    <li
                      key={c.name}
                      className="flex items-center gap-3 px-3 py-2"
                    >
                      <Checkbox
                        id={id}
                        checked={draft.requiredChecks.includes(c.name)}
                        onCheckedChange={(v) => toggleCheck(c.name, v === true)}
                      />
                      <Label
                        htmlFor={id}
                        className="flex-1 text-sm font-normal"
                      >
                        {c.name}
                      </Label>
                      <span className="truncate text-xs text-muted-foreground">
                        {c.pipeline}
                      </span>
                    </li>
                  )
                })}
                {orphaned.map((name) => {
                  const id = `${repo.id}-check-${name}`
                  return (
                    <li
                      key={name}
                      className="flex items-center gap-3 px-3 py-2"
                    >
                      <Checkbox
                        id={id}
                        checked
                        onCheckedChange={(v) => toggleCheck(name, v === true)}
                      />
                      <Label
                        htmlFor={id}
                        className="flex-1 text-sm font-normal"
                      >
                        {name}
                      </Label>
                      <span className="text-xs text-warning-text">
                        No job reports this
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            {repoPipelines.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Checks come from the jobs of{" "}
                {repoPipelines
                  .filter((p) => p.kind !== "CD" && p.kind !== "Release")
                  .map((p, i, list) => (
                    <React.Fragment key={p.id}>
                      <Link
                        href={`/cicd/pipelines/${p.id}`}
                        className="text-foreground underline decoration-muted-foreground/40 underline-offset-4 hover:decoration-foreground"
                      >
                        {p.name}
                      </Link>
                      {i < list.length - 1 ? ", " : ""}
                    </React.Fragment>
                  ))}
                .
              </p>
            )}
          </section>

          <section className="space-y-2">
            <Eyebrow as="h3">Rules</Eyebrow>
            <ul className="divide-y rounded-lg border">
              {switches.map((s) => {
                const id = `${repo.id}-${s.key}`
                return (
                  <li
                    key={s.key}
                    className="flex items-center justify-between gap-4 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <Label htmlFor={id} className="text-sm font-normal">
                        {s.label}
                      </Label>
                      <p className="text-xs text-muted-foreground">{s.hint}</p>
                    </div>
                    <Switch
                      id={id}
                      checked={draft[s.key]}
                      onCheckedChange={(v) =>
                        setDraft((d) => ({ ...d, [s.key]: v }))
                      }
                    />
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </SheetBody>

      <SheetFooterActions
        tertiary={
          changes.length > 0 && (
            <span className="truncate text-xs text-muted-foreground">
              {changes.length} change{changes.length === 1 ? "" : "s"}
            </span>
          )
        }
        primary={
          <Button
            disabled={changes.length === 0}
            onClick={() =>
              level === "Unprotected" && savedLevel !== "Unprotected"
                ? setConfirm(true)
                : save()
            }
          >
            <CheckIcon /> Save rules
          </Button>
        }
      />

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Leave {draft.branch} unprotected?
            </AlertDialogTitle>
            <AlertDialogDescription>
              With these rules anyone with write access can{" "}
              {draft.allowForcePush
                ? "rewrite the history of"
                : "push straight to"}{" "}
              {draft.branch} on {repo.fullName} without review or passing
              checks. The compliance posture score drops and the change is
              written to the audit trail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={save}>
              Save anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
