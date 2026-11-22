"use client"

import * as React from "react"
import { cn } from "cn"
import {
  CheckIcon,
  GitBranchIcon,
  MinusIcon,
  PencilIcon,
  SearchIcon,
  UsersIcon,
} from "lucide-react"
import { toast } from "sonner"

import { EmptyState } from "@/components/shared/empty-state"
import { Section } from "@/components/shared/page-header"
import { StateBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { BranchProtection, Repository } from "@/lib/data/cicd"

import { logCicd } from "../engine"
import { BranchChip, ProviderIcon } from "../kit"
import { pipelineStore, repoStore } from "../store"
import { BranchSheet } from "./branch-sheet"
import {
  availableChecks,
  protectionLevel,
  protectionTone,
  repoTarget,
  type ProtectionLevel,
} from "./shared"

type ToggleKey = "signedCommits" | "linearHistory" | "enforceAdmins"

const toggles: { key: ToggleKey; label: string; on: string; off: string }[] = [
  {
    key: "signedCommits",
    label: "Signed commits",
    on: "Unsigned commits are rejected",
    off: "Unsigned commits are accepted",
  },
  {
    key: "linearHistory",
    label: "Linear history",
    on: "Merge commits are rejected",
    off: "Merge commits are allowed",
  },
  {
    key: "enforceAdmins",
    label: "Admins included",
    on: "Administrators cannot bypass the rules",
    off: "Administrators can bypass the rules",
  },
]

const levels: ProtectionLevel[] = [
  "Protected",
  "Partially protected",
  "Unprotected",
]
const ALL = "All"

function toggleRule(repo: Repository, key: ToggleKey, label: string) {
  const next = !repo.branchProtection[key]
  repoStore.patch(repo.id, (r) => ({
    ...r,
    branchProtection: { ...r.branchProtection, [key]: next },
  }))
  logCicd({
    action: "cicd.branch-protection.changed",
    target: repoTarget(repo),
    summary: `${repo.fullName}: ${label.toLowerCase()} ${next ? "required" : "no longer required"} on ${repo.branchProtection.branch}`,
    before: `${label}: ${next ? "off" : "on"}`,
    after: `${label}: ${next ? "on" : "off"}`,
  })
  const after = protectionLevel({ ...repo.branchProtection, [key]: next })
  const message = `${repo.name}: ${label.toLowerCase()} ${next ? "on" : "off"}`
  const description = `${repo.branchProtection.branch} is now ${after.toLowerCase()}.`
  if (next) toast.success(message, { description })
  else toast.warning(message, { description })
}

/**
 * Branch protection per repository as a rule matrix. The three yes/no rules
 * toggle in place; reviews and status checks open the editor (`?repo=`).
 */
export function BranchProtectionTable({
  openId,
  onOpenChange,
}: {
  openId: string | null
  onOpenChange: (id: string | null) => void
}) {
  const repos = repoStore.use()
  const pipelines = pipelineStore.use()
  const [level, setLevel] = React.useState<string>(ALL)
  const [query, setQuery] = React.useState("")

  const counts = Object.fromEntries(
    levels.map((l) => [
      l,
      repos.filter((r) => protectionLevel(r.branchProtection) === l).length,
    ])
  ) as Record<ProtectionLevel, number>
  const q = query.trim().toLowerCase()
  const visible = repos.filter(
    (r) =>
      (level === ALL || protectionLevel(r.branchProtection) === level) &&
      (!q || `${r.fullName} ${r.language} ${r.id}`.toLowerCase().includes(q))
  )
  const open = repos.find((r) => r.id === openId) ?? null

  return (
    <Section
      title="Branch protection"
      count={repos.length}
      description={`${counts.Protected} protected, ${counts["Partially protected"]} partially, ${counts.Unprotected} unprotected. Protected means review, status checks, signed commits, admins included and no force pushes.`}
      className="min-w-0"
    >
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="h-8 w-full sm:w-64">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search repositories..."
            aria-label="Search repositories"
          />
        </InputGroup>
        <ToggleGroup
          value={[level]}
          onValueChange={(v) => setLevel(String(v[0] ?? ALL))}
          variant="outline"
          size="sm"
          aria-label="Protection state"
          className="max-w-full overflow-x-auto"
        >
          <ToggleGroupItem value={ALL}>All</ToggleGroupItem>
          {levels.map((l) => (
            <ToggleGroupItem key={l} value={l}>
              {l.replace(" protected", "")}
              <span className="text-muted-foreground tabular-nums">
                {counts[l]}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<GitBranchIcon />}
          title="No repository matches"
          description={
            level !== ALL && !q
              ? `No repository is ${level.toLowerCase()} right now.`
              : "Nothing fits that search and state."
          }
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("")
                setLevel(ALL)
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="relative overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[58rem] border-collapse text-sm">
            <caption className="sr-only">
              Branch protection rules per repository
            </caption>
            <thead>
              <tr className="border-b bg-muted/40 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                <th
                  scope="col"
                  className="min-w-60 px-5 py-2 text-left font-medium"
                >
                  Repository
                </th>
                <th
                  scope="col"
                  className="w-40 px-3 py-2 text-left font-medium"
                >
                  State
                </th>
                <th
                  scope="col"
                  className="w-24 px-3 py-2 text-left font-medium"
                >
                  Reviews
                </th>
                <th
                  scope="col"
                  className="w-36 px-3 py-2 text-left font-medium"
                >
                  Status checks
                </th>
                {toggles.map((t) => (
                  <th
                    key={t.key}
                    scope="col"
                    className="w-24 px-2 py-2 text-center font-medium"
                  >
                    {t.label}
                  </th>
                ))}
                <th scope="col" className="w-12 py-2 pr-4">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {visible.map((repo) => (
                <RepoRow
                  key={repo.id}
                  repo={repo}
                  available={availableChecks(repo.id, pipelines).length}
                  onOpen={onOpenChange}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <BranchSheet repo={open} onOpenChange={(o) => !o && onOpenChange(null)} />
    </Section>
  )
}

function RepoRow({
  repo,
  available,
  onOpen,
}: {
  repo: Repository
  available: number
  onOpen: (id: string) => void
}) {
  const bp: BranchProtection = repo.branchProtection
  const level = protectionLevel(bp)
  const total = Math.max(available, bp.requiredChecks.length)
  return (
    <tr
      data-repo={repo.id}
      className="group/row cursor-pointer transition-colors hover:bg-muted/40"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a,button")) return
        onOpen(repo.id)
      }}
    >
      <td className="max-w-0 px-5 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <ProviderIcon provider={repo.provider} className="size-4 shrink-0" />
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => onOpen(repo.id)}
              className="block max-w-full truncate rounded-xs text-left font-mono text-xs font-medium underline decoration-transparent underline-offset-4 outline-none group-hover/row:decoration-muted-foreground/50 focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {repo.fullName}
            </button>
            <BranchChip branch={bp.branch} className="mt-1" />
          </div>
        </div>
      </td>
      <td className="px-3 py-2.5">
        <StateBadge state={level} tone={protectionTone[level]} size="sm" />
      </td>
      <td className="px-3 py-2.5">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 text-sm tabular-nums",
            bp.requiredReviews === 0 && "text-danger-text"
          )}
          title={
            bp.requireCodeOwners ? "Code owner review required" : undefined
          }
        >
          {bp.requiredReviews === 0 ? "None" : bp.requiredReviews}
          {bp.requireCodeOwners && (
            <UsersIcon
              aria-label="Code owners"
              className="size-3 text-muted-foreground"
            />
          )}
        </span>
      </td>
      <td className="px-3 py-2.5">
        <span className="flex items-center gap-2">
          <span aria-hidden className="flex gap-0.5">
            {Array.from({ length: total }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-3 w-1.5 rounded-[2px]",
                  i < bp.requiredChecks.length ? "bg-success" : "bg-muted"
                )}
              />
            ))}
          </span>
          <span
            className={cn(
              "text-xs tabular-nums",
              bp.requiredChecks.length === 0
                ? "text-danger-text"
                : "text-muted-foreground"
            )}
          >
            {bp.requiredChecks.length} of {total}
          </span>
        </span>
      </td>
      {toggles.map((t) => {
        const on = bp[t.key]
        return (
          <td key={t.key} className="px-2 py-2.5 text-center">
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label={`${t.label} on ${repo.fullName}`}
              title={on ? t.on : t.off}
              onClick={() => toggleRule(repo, t.key, t.label)}
              className={cn(
                "inline-flex size-6 items-center justify-center rounded-md border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60 motion-reduce:transition-none",
                on
                  ? "border-success/35 bg-success/15 text-success-text hover:bg-success/25"
                  : "border-dashed border-border text-muted-foreground/50 hover:border-solid hover:bg-muted hover:text-foreground"
              )}
            >
              {on ? (
                <CheckIcon className="size-3.5" strokeWidth={2.5} />
              ) : (
                <MinusIcon className="size-3.5" />
              )}
            </button>
          </td>
        )
      })}
      <td className="py-2.5 pr-4 text-right">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Edit rules for ${repo.fullName}`}
          onClick={() => onOpen(repo.id)}
          className="text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
        >
          <PencilIcon />
        </Button>
      </td>
    </tr>
  )
}
