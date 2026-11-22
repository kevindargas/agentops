import {
  activeFreezeFor,
  approverGroupNames,
  deploymentTime,
  freezeStatus,
  getRepository,
  hasFreezeException,
  openVulnerabilityCounts,
  type Artifact,
  type CicdDeployment,
  type CicdEnvironment,
  type CicdFreezeWindow,
  type DeployStrategy,
  type PipelineRun,
  type PolicyGate,
  type Repository,
} from "@/lib/data/cicd"
import { DAY_MS } from "../kit/format"
import { clock } from "@/lib/data/seed"
import { getUser } from "@/lib/data/users"
import { formatDateTime } from "@/lib/format"

import { branchAllowed } from "../engine"

/**
 * Selectors for the Environments page. Everything takes the store lists as
 * arguments, so stat cards, the lane map, the pre-flight checklist and the
 * approvals queue recount from the same state after every engine action.
 */

/** "Dev" from "Agents · Dev": the lane is already named by its card. */
export function shortEnvName(env: Pick<CicdEnvironment, "name">) {
  return env.name.split(" · ").pop() ?? env.name
}

/** "support-triage" from a repo id, falling back to the id. */
export function repoName(repoId: string) {
  return getRepository(repoId)?.name ?? repoId.replace(/^repo-/, "")
}

/** Container images of a repository, oldest first: the promotion order. */
export function imagesOf(repoId: string, artifacts: Artifact[]) {
  return artifacts
    .filter((a) => a.repoId === repoId && a.type === "Container image")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/* -------------------------------------------------------------------------- */
/* Promotion lanes                                                             */
/* -------------------------------------------------------------------------- */

export interface LaneStop {
  env: CicdEnvironment
  /** Shadow environments hang off the line as a spur instead of sitting on it. */
  spur: boolean
  /** Latest Succeeded deployment of the service here: what is running. */
  current?: CicdDeployment
  /** A deployment of the service that is rolling out or waiting on approval. */
  pending?: CicdDeployment
  /** Newest attempt after `current` that failed, was rejected or rolled back. */
  setback?: CicdDeployment
}

export type Drift =
  /** Nothing upstream to promote. */
  | { kind: "none" }
  /** Same build on both sides. */
  | { kind: "in-sync" }
  /** Upstream runs a newer build: `commits` builds ahead. */
  | { kind: "ahead"; commits: number }
  /** Downstream runs a newer build than upstream (a hotfix went straight in). */
  | { kind: "behind"; commits: number }
  /** The service never reached the downstream environment. */
  | { kind: "never" }

export interface LaneSegment {
  from: LaneStop
  to: LaneStop
  drift: Drift
}

export interface ServiceLine {
  repo: Repository
  stops: LaneStop[]
  /** Keyed by the target environment id. */
  segments: Map<string, LaneSegment>
  /** Newest image in the registry and how many builds it is ahead of the first stop. */
  latest?: Artifact
  inbound: Drift
}

/** Drift between the build upstream and the build downstream. */
export function driftBetween(
  repoId: string,
  fromArtifactId: string | undefined,
  toArtifactId: string | undefined,
  artifacts: Artifact[]
): Drift {
  if (!fromArtifactId) return { kind: "none" }
  if (!toArtifactId) return { kind: "never" }
  if (fromArtifactId === toArtifactId) return { kind: "in-sync" }
  const images = imagesOf(repoId, artifacts)
  const from = images.findIndex((a) => a.id === fromArtifactId)
  const to = images.findIndex((a) => a.id === toArtifactId)
  if (from < 0 || to < 0) return { kind: "ahead", commits: 1 }
  if (from === to) return { kind: "in-sync" }
  return from > to
    ? { kind: "ahead", commits: from - to }
    : { kind: "behind", commits: to - from }
}

/** The environment a stop is promoted from: its nearest non-shadow upstream. */
export function upstreamOf(env: CicdEnvironment, envs: CicdEnvironment[]) {
  return envs
    .filter((e) => e.promotesTo.includes(env.id))
    .sort(
      (a, b) =>
        Number(a.tier === "shadow") - Number(b.tier === "shadow") ||
        b.order - a.order
    )[0]
}

function stopFor(
  env: CicdEnvironment,
  repoId: string,
  deployments: CicdDeployment[]
): LaneStop {
  const own = deployments
    .filter((d) => d.envId === env.id && d.repoId === repoId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const current = [...own]
    .filter((d) => d.status === "Succeeded")
    .sort((a, b) => deploymentTime(b).localeCompare(deploymentTime(a)))[0]
  const pending = own.find(
    (d) => d.status === "In progress" || d.status === "Waiting approval"
  )
  const newest = own[0]
  const setback =
    newest &&
    newest !== current &&
    newest !== pending &&
    (!current || newest.startedAt > current.startedAt) &&
    (newest.status === "Failed" ||
      newest.status === "Rolled back" ||
      newest.status === "Canceled")
      ? newest
      : undefined
  return { env, spur: env.tier === "shadow", current, pending, setback }
}

/** One line per service of a lane, with a stop per environment. */
export function serviceLines(
  laneEnvs: CicdEnvironment[],
  repos: Repository[],
  deployments: CicdDeployment[],
  artifacts: Artifact[]
): ServiceLine[] {
  return repos.map((repo) => {
    const stops = laneEnvs.map((env) => stopFor(env, repo.id, deployments))
    const segments = new Map<string, LaneSegment>()
    for (const to of stops) {
      const upstream = upstreamOf(to.env, laneEnvs)
      const from = stops.find((s) => s.env.id === upstream?.id)
      if (!from) continue
      segments.set(to.env.id, {
        from,
        to,
        drift: driftBetween(
          repo.id,
          from.current?.artifactId,
          to.current?.artifactId,
          artifacts
        ),
      })
    }
    const images = imagesOf(repo.id, artifacts).filter((a) => !a.quarantined)
    const latest = images[images.length - 1]
    const first = stops[0]
    const inbound = latest
      ? driftBetween(repo.id, latest.id, first?.current?.artifactId, artifacts)
      : ({ kind: "none" } as Drift)
    return { repo, stops, segments, latest, inbound }
  })
}

/** Segments where upstream is ahead: what could be promoted right now. */
export function promotableCount(lines: ServiceLine[]) {
  let n = 0
  for (const line of lines)
    for (const seg of line.segments.values())
      if (
        (seg.drift.kind === "ahead" || seg.drift.kind === "never") &&
        !seg.to.spur &&
        !seg.to.pending
      )
        n++
  return n
}

/* -------------------------------------------------------------------------- */
/* Pre-flight checklist                                                        */
/* -------------------------------------------------------------------------- */

export type CheckState = "pass" | "fail" | "warn" | "info"

export interface PreflightCheck {
  id: string
  label: string
  state: CheckState
  detail: string
  /** What would turn a failing check green. */
  unblock?: string
  href?: string
  hrefLabel?: string
}

export interface PreflightInput {
  env: CicdEnvironment
  artifact: Artifact
  /** Branch the artifact was built from. */
  branch?: string
  changeNumber?: string
  gates: PolicyGate[]
  freezeWindows: CicdFreezeWindow[]
  at: Date
}

/**
 * The checks `startDeployment` runs, one row each and in the engine's order,
 * followed by what happens after the request is accepted (approvals, wait
 * timer). A `fail` row means the engine will refuse the deployment.
 */
export function preflightChecks(input: PreflightInput): PreflightCheck[] {
  const { env, artifact, gates, at } = input
  const tier = env.tier
  const out: PreflightCheck[] = []
  const gate = (id: string) => gates.find((g) => g.id === id)
  const mode = (id: string) => gate(id)?.enforcement[tier] ?? "off"
  const exempt = (g: PolicyGate | undefined) =>
    Boolean(
      g?.exemptions.some(
        (x) => x.targetId === artifact.repoId && x.expiresAt > at.toISOString()
      )
    )
  const gateHref = (id: string) => `/cicd/controls?gate=${id}`

  // 1. Lock
  out.push(
    env.lock
      ? {
          id: "lock",
          label: "Environment lock",
          state: "fail",
          detail: `Locked by ${getUser(env.lock.lockedById)?.name ?? env.lock.lockedById}: ${env.lock.reason}`,
          unblock: `Unlock ${env.name} once the investigation is over.`,
        }
      : {
          id: "lock",
          label: "Environment lock",
          state: "pass",
          detail: "The environment is unlocked.",
        }
  )

  // 2. Freeze window
  const freeze = activeFreezeFor(env.id, input.freezeWindows, at)
  const freezeMode = mode("gate-freeze-window")
  if (!freeze) {
    const next = input.freezeWindows
      .filter(
        (w) => w.envIds.includes(env.id) && freezeStatus(w, at) === "Upcoming"
      )
      .sort((a, b) => a.start.localeCompare(b.start))[0]
    out.push({
      id: "freeze",
      label: "Freeze window",
      state: "pass",
      detail: next
        ? `No active freeze. "${next.name}" starts ${formatDateTime(next.start)}.`
        : "No active or upcoming freeze.",
    })
  } else if (freezeMode !== "enforce") {
    out.push({
      id: "freeze",
      label: "Freeze window",
      state: "warn",
      detail: `Inside "${freeze.name}", but the freeze gate is ${freezeMode === "warn" ? "advisory" : "off"} for ${tier}.`,
      href: gateHref("gate-freeze-window"),
      hrefLabel: "Gate",
    })
  } else if (hasFreezeException(freeze, { changeNumber: input.changeNumber })) {
    out.push({
      id: "freeze",
      label: "Freeze window",
      state: "pass",
      detail: `Inside "${freeze.name}"; ${input.changeNumber} holds an approved exception.`,
      href: `/cicd/controls?tab=freezes&freeze=${freeze.id}`,
      hrefLabel: "Window",
    })
  } else {
    const exceptions = freeze.exceptions
      .map((x) => x.changeNumber)
      .filter(Boolean)
    out.push({
      id: "freeze",
      label: "Freeze window",
      state: "fail",
      detail: `Inside "${freeze.name}" until ${formatDateTime(freeze.end)}.`,
      unblock: exceptions.length
        ? `Link a change with an exception (${exceptions.join(", ")}) or wait for the window to end.`
        : "Add an exception to the window on Controls, or wait for it to end.",
      href: `/cicd/controls?tab=freezes&freeze=${freeze.id}`,
      hrefLabel: "Window",
    })
  }

  // 3. Branch
  const allowed = env.protection.allowedBranches
  if (!allowed.length)
    out.push({
      id: "branch",
      label: "Allowed branches",
      state: "pass",
      detail: "Any branch may deploy here.",
    })
  else if (!input.branch)
    out.push({
      id: "branch",
      label: "Allowed branches",
      state: "info",
      detail: `Build branch unknown; ${allowed.join(", ")} may deploy here.`,
    })
  else if (branchAllowed(input.branch, allowed))
    out.push({
      id: "branch",
      label: "Allowed branches",
      state: "pass",
      detail: `Built from ${input.branch}, which matches ${allowed.join(", ")}.`,
    })
  else
    out.push({
      id: "branch",
      label: "Allowed branches",
      state: "fail",
      detail: `Built from ${input.branch}; only ${allowed.join(", ")} may deploy here.`,
      unblock:
        "Pick a build from an allowed branch, or add the branch under Protection.",
    })

  // 4. Quarantine
  out.push(
    artifact.quarantined
      ? {
          id: "quarantine",
          label: "Artifact quarantine",
          state: "fail",
          detail: artifact.quarantineReason ?? "The artifact is quarantined.",
          unblock:
            "Release it from quarantine on Artifacts, or pick another build.",
          href: `/cicd/artifacts?artifact=${artifact.id}`,
          hrefLabel: "Artifact",
        }
      : {
          id: "quarantine",
          label: "Artifact quarantine",
          state: "pass",
          detail: "The artifact is not quarantined.",
        }
  )

  // 5. Policy gates, in the engine's order
  const policy = (
    id: string,
    label: string,
    violated: boolean,
    okDetail: string,
    badDetail: string,
    unblock: string
  ) => {
    const g = gate(id)
    const m = mode(id)
    const base = { id, label, href: gateHref(id), hrefLabel: "Gate" }
    if (!g || m === "off")
      out.push({
        ...base,
        state: "info",
        detail: `Not evaluated: the gate is off for ${tier}.`,
      })
    else if (!violated) out.push({ ...base, state: "pass", detail: okDetail })
    else if (exempt(g))
      out.push({
        ...base,
        state: "warn",
        detail: `${badDetail} ${repoName(artifact.repoId)} holds an exemption.`,
      })
    else if (m === "warn")
      out.push({
        ...base,
        state: "warn",
        detail: `${badDetail} Advisory for ${tier}, so it does not block.`,
      })
    else out.push({ ...base, state: "fail", detail: badDetail, unblock })
  }
  const open = openVulnerabilityCounts(artifact)
  const critical = artifact.vulnerabilities.find(
    (v) => v.severity === "Critical" && v.status === "Open"
  )
  policy(
    "gate-vuln-critical",
    "No open critical vulnerabilities",
    Boolean(critical),
    open.High
      ? `No open criticals (${open.High} high remain).`
      : "No open critical findings.",
    critical
      ? `${critical.id} in ${critical.package} ${critical.installedVersion} is open.`
      : "",
    critical?.fixedVersion
      ? `Rebuild with ${critical.package} ${critical.fixedVersion}, or record an accepted risk on the artifact.`
      : "Record an accepted risk on the artifact, or grant an exemption on the gate."
  )
  policy(
    "gate-signed-artifact",
    "Signed artifact",
    !artifact.signed,
    `Signature verified${artifact.signer ? ` (${artifact.signer})` : ""}.`,
    "The artifact carries no verifiable signature.",
    "Re-run the publish job so cosign signs the image."
  )
  policy(
    "gate-provenance",
    "Build provenance",
    artifact.slsaLevel < 2,
    `SLSA level ${artifact.slsaLevel} provenance attached.`,
    `Provenance is SLSA level ${artifact.slsaLevel}; level 2 is required.`,
    "Build on a hardened runner pool so provenance reaches SLSA 2."
  )
  if (tier === "production" && artifact.repoId === "repo-payments-svc")
    policy(
      "gate-change-ticket",
      "Approved change request",
      !input.changeNumber,
      `${input.changeNumber} is linked.`,
      "Payments is PCI-scoped: production needs a linked change request.",
      "Link an approved change request below."
    )

  // 6. What happens after the request is accepted
  const p = env.protection
  out.push(
    p.requiredApprovals > 0
      ? {
          id: "approvals",
          label: "Required approvals",
          state: "info",
          detail: `Needs ${p.requiredApprovals} approval${p.requiredApprovals === 1 ? "" : "s"} from ${approverGroupNames(p.approverGroupIds).join(" or ") || "any reviewer"}${p.preventSelfApproval ? "; you cannot approve your own request" : ""}. It waits in the approvals queue.`,
        }
      : {
          id: "approvals",
          label: "Required approvals",
          state: "pass",
          detail: "None required: the rollout starts immediately.",
        }
  )
  if (p.waitTimerMin > 0)
    out.push({
      id: "wait",
      label: "Wait timer",
      state: "info",
      detail: `The rollout holds for ${p.waitTimerMin} min after the last approval.`,
    })
  return out
}

export function preflightSummary(checks: PreflightCheck[]) {
  return {
    pass: checks.filter((c) => c.state === "pass").length,
    warn: checks.filter((c) => c.state === "warn").length,
    fail: checks.filter((c) => c.state === "fail").length,
    total: checks.length,
  }
}

/* -------------------------------------------------------------------------- */
/* Strategy                                                                    */
/* -------------------------------------------------------------------------- */

export interface StrategyOption {
  value: DeployStrategy
  summary: string
  steps: string[]
}

/** Rollout strategies with the steps the engine would walk through. */
export function strategyOptions(canarySteps?: string): StrategyOption[] {
  const canary = (canarySteps ?? "5,25,50,100")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  return [
    {
      value: "Rolling",
      summary: "Replace pods in batches; capacity never drops.",
      steps: ["25%", "50%", "75%", "100%"],
    },
    {
      value: "Blue-green",
      summary: "Stand up the new stack, verify, then switch all traffic.",
      steps: ["Provision green", "Smoke test", "Switch traffic", "Retire blue"],
    },
    {
      value: "Canary",
      summary: "Shift traffic in steps with analysis between each.",
      steps: canary.map((s) => `${s}%`),
    },
    {
      value: "Recreate",
      summary: "Stop the old version, then start the new one. Brief downtime.",
      steps: ["Scale to 0", "Start new", "Health check"],
    },
  ]
}

/* -------------------------------------------------------------------------- */
/* Approvals                                                                   */
/* -------------------------------------------------------------------------- */

/** Deployments waiting on a human, oldest request first. */
export function pendingApprovals(deployments: CicdDeployment[]) {
  return deployments
    .filter((d) => d.status === "Waiting approval")
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
}

/** Deployments that went through an approval and are no longer waiting. */
export function decidedApprovals(deployments: CicdDeployment[], limit = 8) {
  const lastDecision = (d: CicdDeployment) =>
    d.approvals.reduce((m, a) => (a.at && a.at > m ? a.at : m), "")
  return deployments
    .filter(
      (d) =>
        d.status !== "Waiting approval" &&
        d.approvals.some((a) => a.status !== "Pending")
    )
    .sort((a, b) => lastDecision(b).localeCompare(lastDecision(a)))
    .slice(0, limit)
}

/** Why `userId` cannot approve a waiting deployment, or undefined when they can. */
export function approvalBlocker(
  dep: CicdDeployment,
  env: CicdEnvironment | undefined,
  run: PipelineRun | undefined,
  userId: string
) {
  if (dep.approvals.some((a) => a.userId === userId && a.status === "Approved"))
    return "You have already approved this deployment."
  if (env?.protection.preventSelfApproval) {
    const requesters = run
      ? [run.trigger.actorId, run.commit.authorId]
      : [dep.deployedById]
    if (requesters.includes(userId))
      return `${env.name} prevents self-approval: you requested this change.`
  }
  if (env?.lock && !dep.runId)
    return `${env.name} is locked. Unlock it before approving.`
  return undefined
}

/* -------------------------------------------------------------------------- */
/* Stats                                                                       */
/* -------------------------------------------------------------------------- */

const finished = (d: CicdDeployment) =>
  d.status === "Succeeded" ||
  d.status === "Failed" ||
  d.status === "Rolled back"

export interface EnvironmentStats {
  today: number
  last7d: number
  prev7d: number
  successRate30d: number | null
  finished30d: number
  failed30d: number
  rolledBack30d: number
  waiting: number
  inFlight: number
  locked: CicdEnvironment[]
  frozen: CicdEnvironment[]
  /** Median hours from image build to a production deployment, last 30 days. */
  timeToProdHours: number | null
  prodDeploys30d: number
}

export function environmentStats(
  deployments: CicdDeployment[],
  envs: CicdEnvironment[],
  artifacts: Artifact[],
  freezeWindows: CicdFreezeWindow[]
): EnvironmentStats {
  const now = clock().getTime()
  const dayStart = clock().toISOString().slice(0, 10)
  const since = (days: number) => new Date(now - days * DAY_MS).toISOString()
  const done = deployments.filter(finished)
  const in30 = done.filter((d) => deploymentTime(d) >= since(30))
  const ok30 = in30.filter((d) => d.status === "Succeeded").length
  const production = new Set(
    envs.filter((e) => e.tier === "production").map((e) => e.id)
  )
  const leadHours = in30
    .filter(
      (d) =>
        production.has(d.envId) && d.status === "Succeeded" && !d.rollbackOf
    )
    .map((d) => {
      const built = artifacts.find((a) => a.id === d.artifactId)?.createdAt
      if (!built || !d.finishedAt) return undefined
      return (
        (new Date(d.finishedAt).getTime() - new Date(built).getTime()) /
        3_600_000
      )
    })
    .filter((h): h is number => h !== undefined && h >= 0)
    .sort((a, b) => a - b)
  return {
    today: done.filter((d) => deploymentTime(d).slice(0, 10) >= dayStart)
      .length,
    last7d: done.filter((d) => deploymentTime(d) >= since(7)).length,
    prev7d: done.filter(
      (d) => deploymentTime(d) >= since(14) && deploymentTime(d) < since(7)
    ).length,
    successRate30d: in30.length
      ? Math.round((ok30 / in30.length) * 1000) / 10
      : null,
    finished30d: in30.length,
    failed30d: in30.filter((d) => d.status === "Failed").length,
    rolledBack30d: in30.filter((d) => d.status === "Rolled back").length,
    waiting: deployments.filter((d) => d.status === "Waiting approval").length,
    inFlight: deployments.filter((d) => d.status === "In progress").length,
    locked: envs.filter((e) => e.lock),
    frozen: envs.filter((e) => activeFreezeFor(e.id, freezeWindows)),
    timeToProdHours: leadHours.length
      ? leadHours[Math.floor(leadHours.length / 2)]
      : null,
    prodDeploys30d: leadHours.length,
  }
}

export interface EnvironmentCadence {
  env: CicdEnvironment
  /** One entry per day, oldest first. */
  days: { date: string; ok: number; bad: number }[]
  total: number
  bad: number
  perWeek: number
  successRate: number | null
}

/** Deployments per day and environment over the last `days`. */
export function environmentCadence(
  deployments: CicdDeployment[],
  envs: CicdEnvironment[],
  days = 30
): EnvironmentCadence[] {
  const now = clock().getTime()
  const keys = Array.from({ length: days }, (_, i) =>
    new Date(now - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10)
  )
  return envs.map((env) => {
    const rows = new Map(keys.map((date) => [date, { date, ok: 0, bad: 0 }]))
    for (const d of deployments) {
      if (d.envId !== env.id || !finished(d)) continue
      const row = rows.get(deploymentTime(d).slice(0, 10))
      if (!row) continue
      if (d.status === "Succeeded") row.ok++
      else row.bad++
    }
    const list = [...rows.values()]
    const total = list.reduce((n, r) => n + r.ok + r.bad, 0)
    const bad = list.reduce((n, r) => n + r.bad, 0)
    return {
      env,
      days: list,
      total,
      bad,
      perWeek: Math.round((total / days) * 7 * 10) / 10,
      successRate: total ? Math.round(((total - bad) / total) * 100) : null,
    }
  })
}

/** Earlier Succeeded deployments of the same service an environment can return to. */
export function rollbackTargets(
  envId: string,
  repoId: string,
  deployments: CicdDeployment[]
) {
  const own = deployments
    .filter(
      (d) =>
        d.envId === envId && d.repoId === repoId && d.status === "Succeeded"
    )
    .sort((a, b) => deploymentTime(b).localeCompare(deploymentTime(a)))
  const current = own[0]
  const seen = new Set<string>(current ? [current.artifactId] : [])
  const targets: CicdDeployment[] = []
  for (const d of own.slice(1)) {
    if (seen.has(d.artifactId)) continue
    seen.add(d.artifactId)
    targets.push(d)
  }
  return { current, targets }
}
