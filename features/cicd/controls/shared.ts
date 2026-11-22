import type { Tone } from "@/components/shared/status-badge"
import { DAY_MS } from "../kit/format"
import {
  pipelineJobs,
  pipelinesForRepo,
  type BranchProtection,
  type CicdFreezeWindow,
  type CicdSecret,
  type EnvironmentTier,
  type GateEnforcement,
  type Pipeline,
  type PolicyGate,
  type Repository,
} from "@/lib/data/cicd"

export const controlsTabs = ["gates", "secrets", "freezes", "branches"] as const
export type ControlsTab = (typeof controlsTabs)[number]

export function isControlsTab(v: string | null | undefined): v is ControlsTab {
  return controlsTabs.includes(v as ControlsTab)
}

/** Strictest first: the order the gate matrix reads left to right. */
export const tierOrder: EnvironmentTier[] = [
  "production",
  "staging",
  "shadow",
  "development",
]

export const enforcementOrder: GateEnforcement[] = ["enforce", "warn", "off"]

export const enforcementLabel: Record<GateEnforcement, string> = {
  enforce: "Enforce",
  warn: "Warn",
  off: "Off",
}

export const enforcementMeaning: Record<GateEnforcement, string> = {
  enforce: "A failing evaluation blocks the run.",
  warn: "A failing evaluation is recorded and the run continues.",
  off: "The gate is not evaluated.",
}

const strictness: Record<GateEnforcement, number> = {
  enforce: 2,
  warn: 1,
  off: 0,
}

/** True when moving from `from` to `to` weakens a gate. */
export function isLoosening(from: GateEnforcement, to: GateEnforcement) {
  return strictness[to] < strictness[from]
}

/* -------------------------------------------------------------------------- */
/* Audit targets                                                               */
/* -------------------------------------------------------------------------- */

export const gateTarget = (g: Pick<PolicyGate, "id" | "name">) => ({
  kind: "policy-gate",
  id: g.id,
  label: g.name,
  href: `/cicd/controls?gate=${g.id}`,
})

export const secretTarget = (s: Pick<CicdSecret, "id" | "name" | "kind">) => ({
  kind: s.kind === "secret" ? "secret" : "variable",
  id: s.id,
  label: s.name,
  href: `/cicd/controls?tab=secrets&secret=${s.id}`,
})

export const freezeTarget = (f: Pick<CicdFreezeWindow, "id" | "name">) => ({
  kind: "freeze-window",
  id: f.id,
  label: f.name,
  href: `/cicd/controls?tab=freezes&freeze=${f.id}`,
})

export const repoTarget = (r: Pick<Repository, "id" | "fullName">) => ({
  kind: "repository",
  id: r.id,
  label: r.fullName,
  href: `/cicd/controls?tab=branches&repo=${r.id}`,
})

/* -------------------------------------------------------------------------- */
/* Branch protection                                                           */
/* -------------------------------------------------------------------------- */

export type ProtectionLevel =
  "Protected" | "Partially protected" | "Unprotected"

export const protectionTone: Record<ProtectionLevel, Tone> = {
  Protected: "success",
  "Partially protected": "warning",
  Unprotected: "danger",
}

/** The rules a fully protected default branch satisfies, with their state. */
export function protectionRules(bp: BranchProtection) {
  return [
    {
      id: "reviews",
      label: "Pull request review",
      met: bp.requiredReviews >= 1,
    },
    {
      id: "checks",
      label: "Required status checks",
      met: bp.requiredChecks.length > 0,
    },
    { id: "signed", label: "Signed commits", met: bp.signedCommits },
    {
      id: "admins",
      label: "Enforced for administrators",
      met: bp.enforceAdmins,
    },
    { id: "force", label: "Force pushes blocked", met: !bp.allowForcePush },
  ]
}

/**
 * At-a-glance state of a branch. Protected: reviews, status checks, signed
 * commits, admin enforcement and no force pushes. Unprotected: neither
 * reviews nor checks, or force pushes allowed. Everything between is partial.
 */
export function protectionLevel(bp: BranchProtection): ProtectionLevel {
  const rules = protectionRules(bp)
  if (rules.every((r) => r.met)) return "Protected"
  if (
    (bp.requiredReviews === 0 && bp.requiredChecks.length === 0) ||
    bp.allowForcePush
  )
    return "Unprotected"
  return "Partially protected"
}

/** Job names a repository's pipelines can report as status checks. */
export function availableChecks(repoId: string, pipelines: Pipeline[]) {
  const out: { name: string; pipeline: string }[] = []
  const seen = new Set<string>()
  for (const p of pipelinesForRepo(repoId, pipelines)) {
    // Deploy pipelines run after the merge, so they cannot gate one.
    if (p.kind === "CD" || p.kind === "Release") continue
    for (const job of pipelineJobs(p)) {
      if (
        job.manual ||
        job.kind === "deploy" ||
        job.kind === "notify" ||
        job.kind === "approval"
      )
        continue
      if (seen.has(job.name)) continue
      seen.add(job.name)
      out.push({ name: job.name, pipeline: p.name })
    }
  }
  return out
}

/* -------------------------------------------------------------------------- */
/* Ids                                                                         */
/* -------------------------------------------------------------------------- */

/** Next `<prefix>NNN` id that is free in `ids`. */
export function nextId(prefix: string, ids: string[], width = 3) {
  const max = ids.reduce((m, id) => {
    const n = id.startsWith(prefix) ? Number(id.slice(prefix.length)) : NaN
    return Number.isFinite(n) ? Math.max(m, n) : m
  }, 0)
  return `${prefix}${String(max + 1).padStart(width, "0")}`
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32)

export const daysBetween = (fromIso: string, to: Date) =>
  Math.floor((to.getTime() - new Date(fromIso).getTime()) / DAY_MS)

export const addDays = (from: Date, days: number) =>
  new Date(from.getTime() + days * DAY_MS).toISOString()
