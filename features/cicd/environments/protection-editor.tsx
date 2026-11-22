"use client"

import * as React from "react"
import { cn } from "cn"
import { MinusIcon, PlusIcon, SaveIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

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
import { Switch } from "@/components/ui/switch"
import type { CicdEnvironment, EnvironmentProtection } from "@/lib/data/cicd"
import { getGroup } from "@/lib/data/users"

import { logCicd } from "../engine"
import { BranchChip } from "../kit"
import { environmentStore } from "../store"

const approverCandidates = ["g-cab", "g-sre", "g-app", "g-sec", "g-cloud"]
const waitItems = [0, 5, 10, 15, 30, 60].map((m) => ({
  value: String(m),
  label: m === 0 ? "No wait" : `${m} minutes`,
}))
const MAX_APPROVALS = 3

function describe(p: EnvironmentProtection) {
  return [
    `${p.requiredApprovals} approval${p.requiredApprovals === 1 ? "" : "s"}`,
    p.waitTimerMin ? `${p.waitTimerMin} min wait` : "no wait",
    p.allowedBranches.length ? p.allowedBranches.join(", ") : "any branch",
    p.preventSelfApproval ? "no self-approval" : "self-approval allowed",
  ].join(" · ")
}

const same = (a: EnvironmentProtection, b: EnvironmentProtection) =>
  JSON.stringify(a) === JSON.stringify(b)

/**
 * Protection rules of one environment. Saving writes to the environment
 * store, which the engine and the pre-flight checklist read live: raise the
 * approvals here and the next promotion waits in the approvals queue.
 */
export function ProtectionEditor({ env }: { env: CicdEnvironment }) {
  const [draft, setDraft] = React.useState(env.protection)
  const [branch, setBranch] = React.useState("")
  const dirty = !same(draft, env.protection)
  const groups = [
    ...new Set([...approverCandidates, ...env.protection.approverGroupIds]),
  ]
  const needsGroup =
    draft.requiredApprovals > 0 && draft.approverGroupIds.length === 0
  const branchValue = branch.trim()
  const branchError =
    branchValue && /\s/.test(branchValue)
      ? "Branch patterns cannot contain spaces."
      : draft.allowedBranches.includes(branchValue)
        ? "Already on the list."
        : undefined

  const patch = (next: Partial<EnvironmentProtection>) =>
    setDraft((d) => ({ ...d, ...next }))

  function addBranch() {
    if (!branchValue || branchError) return
    patch({ allowedBranches: [...draft.allowedBranches, branchValue] })
    setBranch("")
  }

  function save() {
    if (needsGroup) return
    const before = describe(env.protection)
    environmentStore.patch(env.id, { protection: draft })
    logCicd({
      action: "cicd.environment.protection_changed",
      target: {
        kind: "environment",
        id: env.id,
        label: env.name,
        href: `/cicd/environments?env=${env.id}`,
      },
      summary: `Changed protection rules of ${env.name}`,
      before,
      after: describe(draft),
    })
    toast.success(`Protection rules saved for ${env.name}`, {
      description: `${describe(draft)}. New promotions are checked against these rules.`,
    })
  }

  return (
    <div className="flex flex-col gap-5">
      <Field>
        <FieldLabel id="prot-approvals">Required approvals</FieldLabel>
        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-labelledby="prot-approvals"
            className="inline-flex items-center rounded-lg border"
          >
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Fewer approvals"
              disabled={draft.requiredApprovals <= 0}
              onClick={() =>
                patch({ requiredApprovals: draft.requiredApprovals - 1 })
              }
            >
              <MinusIcon />
            </Button>
            <output className="w-8 text-center text-sm font-medium tabular-nums">
              {draft.requiredApprovals}
            </output>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="More approvals"
              disabled={draft.requiredApprovals >= MAX_APPROVALS}
              onClick={() =>
                patch({ requiredApprovals: draft.requiredApprovals + 1 })
              }
            >
              <PlusIcon />
            </Button>
          </div>
          <span className="text-xs text-muted-foreground">
            {draft.requiredApprovals === 0
              ? "Deployments start without a reviewer."
              : `Every deployment waits for ${draft.requiredApprovals} reviewer${draft.requiredApprovals === 1 ? "" : "s"}.`}
          </span>
        </div>
      </Field>

      <Field data-invalid={needsGroup ? true : undefined}>
        <FieldLabel id="prot-groups">Approver groups</FieldLabel>
        <div
          role="group"
          aria-labelledby="prot-groups"
          className="grid gap-x-4 gap-y-2 sm:grid-cols-2"
        >
          {groups.map((id) => {
            const checked = draft.approverGroupIds.includes(id)
            return (
              <label
                key={id}
                className={cn(
                  "flex cursor-pointer items-center gap-2 text-sm",
                  draft.requiredApprovals === 0 && "text-muted-foreground"
                )}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(on) =>
                    patch({
                      approverGroupIds: on
                        ? [...draft.approverGroupIds, id]
                        : draft.approverGroupIds.filter((g) => g !== id),
                    })
                  }
                />
                {getGroup(id)?.name ?? id}
              </label>
            )
          })}
        </div>
        {needsGroup ? (
          <FieldError>
            Pick at least one group, or nobody can approve a deployment.
          </FieldError>
        ) : (
          <FieldDescription>
            Members of any selected group can approve.
          </FieldDescription>
        )}
      </Field>

      <Field>
        <FieldLabel htmlFor="prot-wait">Wait timer</FieldLabel>
        <Select
          value={String(draft.waitTimerMin)}
          onValueChange={(v) => v && patch({ waitTimerMin: Number(v) })}
          items={waitItems}
        >
          <SelectTrigger id="prot-wait" className="w-full sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {waitItems.map((w) => (
              <SelectItem key={w.value} value={w.value}>
                {w.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>
          Hold the rollout after the last approval, so a reviewer can still pull
          the brake.
        </FieldDescription>
      </Field>

      <Field data-invalid={branchError ? true : undefined}>
        <FieldLabel htmlFor="prot-branch">Allowed branches</FieldLabel>
        {draft.allowedBranches.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {draft.allowedBranches.map((b) => (
              <li key={b} className="inline-flex items-center">
                <BranchChip branch={b} className="rounded-r-none" />
                <button
                  type="button"
                  aria-label={`Remove ${b}`}
                  onClick={() =>
                    patch({
                      allowedBranches: draft.allowedBranches.filter(
                        (x) => x !== b
                      ),
                    })
                  }
                  className="inline-flex h-5 items-center rounded-r-md bg-muted px-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <XIcon className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            No rule: builds from any branch may deploy here.
          </p>
        )}
        <div className="flex gap-2">
          <Input
            id="prot-branch"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                addBranch()
              }
            }}
            placeholder="main, release/**, hotfix/*"
            className="font-mono sm:max-w-64"
            aria-invalid={branchError ? true : undefined}
            autoComplete="off"
          />
          <Button
            variant="outline"
            onClick={addBranch}
            disabled={!branchValue || Boolean(branchError)}
          >
            <PlusIcon /> Add
          </Button>
        </div>
        {branchError ? (
          <FieldError>{branchError}</FieldError>
        ) : (
          <FieldDescription>
            Exact names, <span className="font-mono">prefix/**</span> or{" "}
            <span className="font-mono">prefix*</span>.
          </FieldDescription>
        )}
      </Field>

      <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
        <span className="flex flex-col gap-0.5">
          <span id="prot-self" className="text-sm font-medium">
            Prevent self-approval
          </span>
          <span className="text-xs text-muted-foreground">
            Whoever requested the deployment or authored the commit cannot
            approve it.
          </span>
        </span>
        <Switch
          aria-labelledby="prot-self"
          checked={draft.preventSelfApproval}
          onCheckedChange={(on) => patch({ preventSelfApproval: on })}
        />
      </div>

      <div className="flex items-center justify-between gap-2 border-t pt-4">
        <span className="text-xs text-muted-foreground">
          {dirty ? "Unsaved changes" : "Rules are up to date"}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={!dirty}
            onClick={() => setDraft(env.protection)}
          >
            Reset
          </Button>
          <Button disabled={!dirty || needsGroup} onClick={save}>
            <SaveIcon /> Save rules
          </Button>
        </div>
      </div>
    </div>
  )
}
