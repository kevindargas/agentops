/**
 * Seeded CI/CD history: ~30 days of pipeline runs simulated from the pipeline
 * definitions, plus the artifacts those runs published and the deployments
 * they performed. Everything downstream (environments, runner state, test
 * insights, gates, DORA metrics) is derived from these three lists.
 *
 * Coherence with the rest of the console:
 * - Agent deploy runs ship real releases (`rel-`) and stop at the same
 *   approval the release is waiting on.
 * - Eval jobs reference real eval runs (`ev-`) and fail when that run failed.
 * - Payments production deployments reference real change requests (`CHG`).
 */

import {
  getPipeline,
  getRepository,
  cicdHash,
  imageDigestFor,
  imageNameFor,
  poolIdForLabel,
  repositories,
  runnerIdFor,
  runnerSeedCounts,
} from "./cicd-core"
import {
  advanceRun,
  cancelRunTransition,
  instantiateRun,
  runJobs,
  runTimeAt,
  shaFor,
  type PlannedFailure,
  type PlannedGateDecision,
  type RunSpec,
  type SimHooks,
} from "./cicd-sim"
import type {
  Artifact,
  ArtifactType,
  CicdDeployment,
  CicdDeploymentStatus,
  CicdEnvironment,
  DeployStrategy,
  FailureCategory,
  PipelineRun,
  RunCommit,
  RunJob,
  RunLinks,
  RunTrigger,
  SbomComponent,
  Vulnerability,
  VulnerabilitySeverity,
  VulnerabilityStatus,
} from "./cicd-types"
import { releases } from "./deployments"
import { evalRuns } from "./evals"
import {
  chance,
  createRng,
  hoursAgo,
  int,
  NOW,
  pick,
  weighted,
  type Rng,
} from "./seed"

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const now = NOW.getTime()
const iso = (ms: number) => new Date(ms).toISOString()

/** Length of the seeded run history in days. */
export const CICD_HISTORY_DAYS = 30

/* -------------------------------------------------------------------------- */
/* Environments (static part)                                                  */
/* -------------------------------------------------------------------------- */

const environmentSeeds: Omit<CicdEnvironment, "currentDeploymentId">[] = [
  {
    id: "env-agents-dev",
    name: "Agents · Dev",
    tier: "development",
    lane: "Agents",
    region: "us-east-1",
    cluster: "eks-staging-east",
    clusterId: "ci-013",
    url: "https://dev.agents.agentops.dev",
    description:
      "Every green main build lands here automatically. Synthetic traffic only.",
    health: "Healthy",
    protection: {
      requiredApprovals: 0,
      approverGroupIds: [],
      waitTimerMin: 0,
      allowedBranches: [],
      preventSelfApproval: false,
    },
    promotesTo: ["env-agents-staging"],
    order: 0,
    ownerGroupId: "g-sre",
  },
  {
    id: "env-agents-staging",
    name: "Agents · Staging",
    tier: "staging",
    lane: "Agents",
    region: "us-east-1",
    cluster: "eks-staging-east",
    clusterId: "ci-013",
    url: "https://staging.agents.agentops.dev",
    description:
      "Release candidates run the golden-set eval gate here against production-shaped data.",
    health: "Healthy",
    protection: {
      requiredApprovals: 0,
      approverGroupIds: [],
      waitTimerMin: 0,
      allowedBranches: ["main", "release/**"],
      preventSelfApproval: false,
    },
    promotesTo: ["env-agents-shadow", "env-agents-prod-us"],
    order: 1,
    ownerGroupId: "g-sre",
  },
  {
    id: "env-agents-shadow",
    name: "Agents · Shadow",
    tier: "shadow",
    lane: "Agents",
    region: "us-east-1",
    cluster: "eks-prod-east",
    clusterId: "ci-012",
    url: "https://shadow.agents.agentops.dev",
    description:
      "Mirrors production traffic without serving answers, for comparing a candidate against the live version.",
    health: "Healthy",
    protection: {
      requiredApprovals: 0,
      approverGroupIds: [],
      waitTimerMin: 0,
      allowedBranches: ["main", "release/**"],
      preventSelfApproval: false,
    },
    promotesTo: ["env-agents-prod-us"],
    order: 2,
    ownerGroupId: "g-sre",
  },
  {
    id: "env-agents-prod-us",
    name: "Agents · Production US",
    tier: "production",
    lane: "Agents",
    region: "us-east-1",
    cluster: "eks-prod-east",
    clusterId: "ci-012",
    url: "https://agents.agentops.dev",
    description:
      "Primary production region. Canary rollout behind one approval from the CAB or SRE.",
    health: "Healthy",
    protection: {
      requiredApprovals: 1,
      approverGroupIds: ["g-cab", "g-sre"],
      waitTimerMin: 0,
      allowedBranches: ["main"],
      preventSelfApproval: true,
    },
    promotesTo: ["env-agents-prod-eu"],
    order: 3,
    ownerGroupId: "g-sre",
  },
  {
    id: "env-agents-prod-eu",
    name: "Agents · Production EU",
    tier: "production",
    lane: "Agents",
    region: "eu-west-1",
    cluster: "eks-prod-eu-west",
    url: "https://eu.agents.agentops.dev",
    description:
      "Second production region, promoted after the US rollout holds its smoke tests.",
    health: "Degraded",
    protection: {
      requiredApprovals: 1,
      approverGroupIds: ["g-cab", "g-sre"],
      waitTimerMin: 10,
      allowedBranches: ["main"],
      preventSelfApproval: true,
    },
    lock: {
      lockedById: "u-018",
      reason:
        "Investigating elevated p95 latency on the eu-west-1 model gateway. No deployments until the regional failover test completes.",
      since: hoursAgo(3.2),
    },
    promotesTo: [],
    order: 4,
    ownerGroupId: "g-sre",
  },
  {
    id: "env-svc-staging",
    name: "Services · Staging",
    tier: "staging",
    lane: "Services",
    region: "us-east-1",
    cluster: "eks-staging-east",
    clusterId: "ci-013",
    url: "https://staging.portal.agentops.dev",
    description:
      "Pre-production for the portal and payments services with masked production data.",
    health: "Healthy",
    protection: {
      requiredApprovals: 0,
      approverGroupIds: [],
      waitTimerMin: 0,
      allowedBranches: ["main", "hotfix/**"],
      preventSelfApproval: false,
    },
    promotesTo: ["env-svc-prod"],
    order: 0,
    ownerGroupId: "g-app",
  },
  {
    id: "env-svc-prod",
    name: "Services · Production",
    tier: "production",
    lane: "Services",
    region: "us-east-1",
    cluster: "eks-prod-east",
    clusterId: "ci-012",
    url: "https://portal.agentops.dev",
    description:
      "Customer-facing services. Two approvals and a five-minute wait timer before any rollout.",
    health: "Healthy",
    protection: {
      requiredApprovals: 2,
      approverGroupIds: ["g-cab", "g-app"],
      waitTimerMin: 5,
      allowedBranches: ["main", "hotfix/**"],
      preventSelfApproval: true,
    },
    promotesTo: [],
    order: 1,
    ownerGroupId: "g-app",
  },
]

/** Start of the freeze on Services production that is active at `NOW`. */
export const ACTIVE_FREEZE_START = iso(now - 20.5 * HOUR)

/* -------------------------------------------------------------------------- */
/* Run seeds                                                                   */
/* -------------------------------------------------------------------------- */

interface Seed {
  key: string
  pipelineId: string
  at: number
  branch: string
  onDefault: boolean
  trigger: Omit<RunTrigger, "upstreamRunId">
  upstreamKey?: string
  commit: RunCommit
  pr?: { number: number; title: string }
  version?: string
  links?: RunLinks
  failure?: PlannedFailure
  gateDecisions?: Record<string, PlannedGateDecision>
  skipped?: boolean
  cancelAtSec?: number
  queueSec: number
  retryOfKey?: string
  /** Shares runners with the other runs that are in flight at `NOW`. */
  live?: boolean
  /** Release build: also publishes a model bundle. */
  bundle?: boolean
  /** Eligible for an eval-run link or a downstream deploy. */
  plainMain?: boolean
  /** Multiplier on job durations. */
  scale?: number
  patch?: (run: PipelineRun) => PipelineRun
}

interface CiProfile {
  pipelineId: string
  perDay: number
  prShare: number
  authors: string[]
  failPr: number
  failMain: number
  mix: [FailureCategory, number][]
  messages: string[]
  prBase: number
}

const agentMessages = [
  "feat(router): prefer cached tool results for repeat lookups",
  "fix(prompt): stop quoting internal notes in customer drafts",
  "chore(deps): bump langgraph to 0.6.4",
  "feat(tools): add incident lookup through the tool gateway",
  "refactor(graph): split the triage node into classify and route",
  "fix(retrieval): respect document ACLs in hybrid search",
  "test: cover fallback when the primary model times out",
  "perf(retrieval): batch embedding calls",
  "feat(guardrails): redact account numbers before tool calls",
  "chore(evals): refresh the golden set snapshot",
  "fix(memory): expire session summaries after 30 days",
  "feat(prompt): cite knowledge articles inline",
  "fix(tools): retry idempotent calls on 429",
  "chore(deps): bump agent-runtime sdk to 1.19.0",
  "feat(routing): fall back to the smaller model under load",
]

const defaultMix: [FailureCategory, number][] = [
  ["Test failure", 34],
  ["Build error", 22],
  ["Flaky test", 14],
  ["Infrastructure", 10],
  ["Policy gate", 12],
  ["Timeout", 8],
]

const ciProfiles: CiProfile[] = [
  {
    pipelineId: "pl-support-triage-ci",
    perDay: 1.05,
    prShare: 0.58,
    authors: ["u-002", "u-014", "u-020"],
    failPr: 0.19,
    failMain: 0.06,
    mix: defaultMix,
    messages: agentMessages,
    prBase: 412,
  },
  {
    pipelineId: "pl-it-helpdesk-ci",
    perDay: 1.0,
    prShare: 0.6,
    authors: ["u-020", "u-014", "u-002"],
    failPr: 0.27,
    failMain: 0.1,
    mix: [
      ["Flaky test", 34],
      ["Test failure", 26],
      ["Build error", 16],
      ["Infrastructure", 10],
      ["Policy gate", 8],
      ["Timeout", 6],
    ],
    messages: agentMessages,
    prBase: 655,
  },
  {
    pipelineId: "pl-ops-analyst-ci",
    perDay: 0.75,
    prShare: 0.55,
    authors: ["u-001", "u-018", "u-014"],
    failPr: 0.16,
    failMain: 0.05,
    mix: defaultMix,
    messages: agentMessages,
    prBase: 238,
  },
  {
    pipelineId: "pl-change-risk-ci",
    perDay: 0.8,
    prShare: 0.56,
    authors: ["u-004", "u-014", "u-018"],
    failPr: 0.15,
    failMain: 0.05,
    mix: defaultMix,
    messages: agentMessages,
    prBase: 301,
  },
  {
    pipelineId: "pl-policy-answers-ci",
    perDay: 0.6,
    prShare: 0.55,
    authors: ["u-007", "u-014"],
    failPr: 0.18,
    failMain: 0.06,
    mix: defaultMix,
    messages: agentMessages,
    prBase: 174,
  },
  {
    pipelineId: "pl-agent-runtime-ci",
    perDay: 1.45,
    prShare: 0.62,
    authors: ["u-010", "u-018", "u-014", "u-003"],
    failPr: 0.22,
    failMain: 0.09,
    mix: [
      ["Flaky test", 28],
      ["Test failure", 24],
      ["Build error", 22],
      ["Infrastructure", 14],
      ["Timeout", 8],
      ["Policy gate", 4],
    ],
    messages: [
      "feat(gateway): resume MCP sessions after a restart",
      "fix(router): preserve the idempotency key on failover",
      "perf(tracing): batch span export",
      "chore(deps): bump otel to 1.38",
      "feat(guardrails): pre-dispatch verdict hook",
      "fix(gateway): apply backpressure at 64 in-flight calls",
      "refactor(router): extract provider weights",
      "test(gateway): add a backpressure integration test",
      "feat(sdk): typed tool results in the Python client",
      "fix(tracing): flush the batcher on shutdown",
    ],
    prBase: 1288,
  },
  {
    pipelineId: "pl-portal-web-ci",
    perDay: 1.55,
    prShare: 0.64,
    authors: ["u-014", "u-017", "u-011"],
    failPr: 0.26,
    failMain: 0.08,
    mix: [
      ["Flaky test", 34],
      ["Test failure", 24],
      ["Build error", 24],
      ["Infrastructure", 8],
      ["Timeout", 6],
      ["Policy gate", 4],
    ],
    messages: [
      "feat(checkout): saved payment methods",
      "fix(assistant): keep the stream open across route changes",
      "chore(deps): bump next to 16.4.3",
      "feat(catalog): cost-centre override on laptop orders",
      "fix(approvals): disable approve for the requester",
      "style(nav): tighten sidebar spacing",
      "perf(images): lazy-load catalog thumbnails",
      "test(e2e): stabilise the SSO redirect helper",
      "feat(assistant): show citations in the side panel",
      "fix(a11y): label icon-only buttons in the header",
    ],
    prBase: 2104,
  },
  {
    pipelineId: "pl-payments-svc-ci",
    perDay: 1.05,
    prShare: 0.6,
    authors: ["u-011", "u-006", "u-014"],
    failPr: 0.24,
    failMain: 0.09,
    mix: [
      ["Flaky test", 30],
      ["Test failure", 22],
      ["Build error", 16],
      ["Policy gate", 14],
      ["Infrastructure", 10],
      ["Timeout", 8],
    ],
    messages: [
      "feat(refunds): partial refunds on captured intents",
      "chore(deps): bump ktor to 3.3.1",
      "fix(ledger): take row locks in posting order",
      "feat(webhooks): tolerate five minutes of clock skew",
      "refactor(settlement): merchant-timezone cutoffs",
      "test(it): wiremock latency fixtures",
      "fix(retry): cap exponential backoff at 30s",
      "feat(intents): idempotency scope per merchant",
    ],
    prBase: 947,
  },
]

const branchFor = (message: string) => {
  const m = message.match(/^(\w+)(?:\([^)]*\))?:\s*(.+)$/)
  const type = m?.[1] ?? "chore"
  const subject = (m?.[2] ?? message)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30)
    .replace(/-$/, "")
  return `${type}/${subject}`
}

const midnight = Math.floor(now / DAY) * DAY

function buildSeeds(): Seed[] {
  const rng = createRng(8842)
  const seeds: Seed[] = []
  const prCounter = new Map<string, number>()

  /* ---- Random CI traffic ---- */
  for (const profile of ciProfiles) {
    for (let d = CICD_HISTORY_DAYS - 1; d >= 0; d--) {
      const dayStart = midnight - d * DAY
      const weekday = new Date(dayStart).getUTCDay()
      const weekend = weekday === 0 || weekday === 6
      const rate =
        profile.perDay *
        (weekend ? 0.22 : 1) *
        (1.32 - (0.62 * d) / (CICD_HISTORY_DAYS - 1))
      const count = Math.floor(rate) + (chance(rng, rate % 1) ? 1 : 0)
      for (let i = 0; i < count; i++) {
        const at = dayStart + Math.round((7 + rng() * 12.5) * HOUR)
        const message = pick(rng, profile.messages)
        const author = pick(rng, profile.authors)
        const isPr = chance(rng, profile.prShare)
        const failed = chance(rng, isPr ? profile.failPr : profile.failMain)
        const category = weighted(rng, profile.mix)
        const canceled = isPr && !failed && chance(rng, 0.045)
        const skipped = !failed && !canceled && chance(rng, 0.018)
        const cancelAt = int(rng, 35, 210)
        const queue =
          int(rng, 3, 38) + (chance(rng, 0.12) ? int(rng, 40, 190) : 0)
        const scale = 0.92 + rng() * 0.2
        if (at > now - 28 * MIN || at < now - CICD_HISTORY_DAYS * DAY) continue
        const key = `${profile.pipelineId}:${d}:${i}`
        let pr: Seed["pr"]
        if (isPr) {
          const n = (prCounter.get(profile.pipelineId) ?? profile.prBase) + 1
          prCounter.set(profile.pipelineId, n)
          pr = { number: n, title: message }
        }
        seeds.push({
          key,
          pipelineId: profile.pipelineId,
          at,
          branch: isPr ? branchFor(message) : "main",
          onDefault: !isPr,
          trigger: { kind: isPr ? "pull_request" : "push", actorId: author },
          commit: { sha: shaFor(key), message, authorId: author },
          pr,
          failure: failed ? { category } : undefined,
          skipped,
          cancelAtSec: canceled ? cancelAt : undefined,
          queueSec: queue,
          plainMain: !isPr && !failed && !skipped,
          scale: Math.round(scale * 100) / 100,
        })
      }
    }
  }

  /* ---- Eval-run links on agent CI ---- */
  for (const profile of ciProfiles) {
    const pipeline = getPipeline(profile.pipelineId)!
    const agentId = getRepository(pipeline.repoId)?.agentId
    if (!agentId) continue
    const linked = evalRuns.filter(
      (r) =>
        r.agentId === agentId &&
        r.trigger === "CI" &&
        (r.status === "Passed" || r.status === "Failed")
    )
    const candidates = seeds
      .filter((s) => s.pipelineId === profile.pipelineId && s.plainMain)
      .sort((a, b) => b.at - a.at)
    linked.forEach((ev, i) => {
      const seed = candidates[i]
      if (!seed) return
      seed.links = { ...seed.links, evalRunId: ev.id }
      if (ev.status === "Failed") {
        seed.failure = {
          category: "Eval gate",
          defId: "eval",
          message: `Composite ${ev.composite} on ${ev.id}: ${ev.regressions} regressions against the baseline. Release gate requires a clean run above 85.`,
        }
        seed.plainMain = false
      }
    })
  }

  /* ---- Nightly evals ---- */
  {
    const matrixAgents: Record<string, string> = {
      "agt-support-triage": "support-triage",
      "agt-it-helpdesk": "it-helpdesk",
      "agt-ops-analyst": "ops-analyst",
      "agt-change-risk": "change-risk",
    }
    const scheduled = evalRuns.filter(
      (r) =>
        r.trigger === "Scheduled" &&
        matrixAgents[r.agentId] &&
        (r.status === "Passed" || r.status === "Failed")
    )
    for (let d = 0; d < CICD_HISTORY_DAYS; d++) {
      const at = midnight - d * DAY + 2 * HOUR
      if (at < now - CICD_HISTORY_DAYS * DAY) continue
      const key = `nightly:${d}`
      const ev = scheduled[d]
      const infra = !ev && d % 11 === 7
      seeds.push({
        key,
        pipelineId: "pl-agent-evals-nightly",
        at,
        branch: "main",
        onDefault: true,
        trigger: { kind: "schedule" },
        commit: {
          sha: shaFor(`eval-harness:${Math.floor(d / 3)}`),
          message: pick(rng, [
            "chore(datasets): refresh golden set snapshots",
            "feat(evaluators): add citation-precision judge",
            "fix(runner): retry judge calls on 529",
            "chore(deps): bump evalctl to 2.8.0",
          ]),
          authorId: pick(rng, ["u-018", "u-001"]),
        },
        links: ev ? { evalRunId: ev.id } : undefined,
        failure:
          ev?.status === "Failed"
            ? {
                category: "Eval gate",
                defId: "eval",
                matrixValue: matrixAgents[ev.agentId],
                message: `Composite ${ev.composite} on ${ev.id}: ${ev.regressions} regressions on the golden set. Nightly gate requires no regressions above the 85 threshold.`,
              }
            : infra
              ? { category: "Infrastructure", defId: "eval" }
              : undefined,
        queueSec: int(rng, 2, 9),
      })
    }
  }

  /* ---- Drift detection (paused two days ago) ---- */
  for (let d = 2; d < CICD_HISTORY_DAYS; d++) {
    const at = midnight - d * DAY + 5.5 * HOUR
    const key = `drift:${d}`
    seeds.push({
      key,
      pipelineId: "pl-platform-drift",
      at,
      branch: "main",
      onDefault: true,
      trigger: { kind: "schedule" },
      commit: {
        sha: shaFor(`platform-infra:${Math.floor(d / 4)}`),
        message: pick(rng, [
          "feat(eks): add the gpu-eval node group",
          "chore(providers): bump aws provider to 6.14",
          "fix(iam): scope the deploy role to the agents namespace",
          "feat(runners): raise k8s build pool max to 12",
        ]),
        authorId: pick(rng, ["u-003", "u-010"]),
      },
      failure:
        d === 4 || d === 19
          ? { category: "Timeout", defId: "plan" }
          : d === 11
            ? { category: "Infrastructure", defId: "plan" }
            : undefined,
      queueSec: int(rng, 2, 8),
    })
  }

  /* ---- Runtime releases ---- */
  ;[
    { d: 24.2, tag: "v1.18.0", by: "u-010" },
    { d: 17.1, tag: "v1.18.1", by: "u-018" },
    { d: 9.3, tag: "v1.19.0", by: "u-010" },
    { d: 2.15, tag: "v1.19.1", by: "u-010" },
  ].forEach((r) => {
    const key = `runtime-release:${r.tag}`
    seeds.push({
      key,
      pipelineId: "pl-agent-runtime-release",
      at: now - r.d * DAY,
      branch: r.tag,
      onDefault: true,
      trigger: { kind: "tag", actorId: r.by, tag: r.tag },
      commit: {
        sha: shaFor(key),
        message: `release: agent-runtime ${r.tag}`,
        authorId: r.by,
      },
      version: r.tag.slice(1),
      queueSec: int(rng, 3, 12),
    })
  })

  /* ---- Agent releases: a release build, then the deploy run ---- */
  const agentCd: Record<string, string> = {
    "agt-support-triage": "support-triage",
    "agt-it-helpdesk": "it-helpdesk",
    "agt-change-risk": "change-risk",
  }
  const agentApprovers = ["u-004", "u-018", "u-001", "u-010"]
  for (const rel of releases) {
    const slug = agentCd[rel.agentId]
    if (!slug || rel.stage === "Draft" || rel.environment !== "production")
      continue
    const waiting = rel.stage === "Pending approval"
    const waitSec = int(rng, 9, 150) * 60
    const deployedMs = rel.deployedAt
      ? new Date(rel.deployedAt).getTime()
      : undefined
    const cdAt = waiting
      ? new Date(rel.createdAt).getTime() + 30 * MIN
      : deployedMs! - waitSec * 1000 - 11 * MIN
    if (cdAt < now - (CICD_HISTORY_DAYS - 0.5) * DAY || cdAt > now) continue
    const buildAt = cdAt - 21 * MIN
    const buildKey = `release-build:${rel.id}`
    const actor = rel.deployedById
    const commit: RunCommit = {
      sha: shaFor(buildKey),
      message: `release: ${rel.version} ${rel.summary.charAt(0).toLowerCase()}${rel.summary.slice(1)}`,
      authorId: actor,
    }
    seeds.push({
      key: buildKey,
      pipelineId: `pl-${slug}-ci`,
      at: buildAt,
      branch: "main",
      onDefault: true,
      trigger: { kind: "push", actorId: actor },
      commit,
      version: rel.version,
      links: rel.evalGate ? { evalRunId: rel.evalGate.runId } : undefined,
      queueSec: int(rng, 3, 20),
      bundle: true,
    })
    const approver =
      rel.approvers.find((a) => a.status === "approved" && a.userId !== actor)
        ?.userId ?? agentApprovers.find((u) => u !== actor)!
    const cdSeed: Seed = {
      key: `release-cd:${rel.id}`,
      pipelineId: `pl-${slug}-cd`,
      at: cdAt,
      branch: "main",
      onDefault: true,
      trigger: { kind: "upstream", actorId: actor },
      upstreamKey: buildKey,
      commit,
      version: rel.version,
      links: {
        releaseId: rel.id,
        evalRunId: rel.evalGate?.runId,
      },
      gateDecisions: waiting
        ? undefined
        : {
            "approve-prod": {
              status: "Approved",
              by: [
                {
                  userId: approver,
                  comment: `Eval gate ${rel.evalGate ? `${rel.evalGate.score} on ${rel.evalGate.runId}` : "green"}, staging smoke clean. Approved for canary.`,
                },
              ],
              waitSec,
            },
          },
      queueSec: int(rng, 2, 10),
    }
    // One release needed a second attempt: staging rollout lost its runner.
    if (rel.id === "rel-1001") {
      seeds.push({
        ...cdSeed,
        key: `release-cd:${rel.id}:attempt-1`,
        at: cdAt - 19 * MIN,
        gateDecisions: undefined,
        failure: {
          category: "Infrastructure",
          defId: "deploy-staging",
          message:
            "The runner lost communication with the server: the node was drained by the cluster autoscaler while the job was running.",
        },
      })
      cdSeed.retryOfKey = `release-cd:${rel.id}:attempt-1`
    }
    seeds.push(cdSeed)
  }

  /* ---- An IT Helpdesk candidate that the eval gate stopped ---- */
  {
    const buildKey = "candidate-build:it-helpdesk:eval-fail"
    const at = now - 6.4 * DAY
    const commit: RunCommit = {
      sha: shaFor(buildKey),
      message: "feat(prompt): shorter password-reset instructions",
      authorId: "u-020",
    }
    seeds.push({
      key: buildKey,
      pipelineId: "pl-it-helpdesk-ci",
      at,
      branch: "main",
      onDefault: true,
      trigger: { kind: "push", actorId: "u-020" },
      commit,
      version: "v2.10.0-rc.1",
      queueSec: 9,
    })
    seeds.push({
      key: "candidate-cd:it-helpdesk:eval-fail",
      pipelineId: "pl-it-helpdesk-cd",
      at: at + 22 * MIN,
      branch: "main",
      onDefault: true,
      trigger: { kind: "upstream", actorId: "u-020" },
      upstreamKey: buildKey,
      commit,
      version: "v2.10.0-rc.1",
      links: { evalRunId: "ev-2136" },
      failure: {
        category: "Eval gate",
        defId: "eval-gate",
        message:
          "Composite 84 on ev-2136 is below the release threshold of 85 (regressions on the password-reset cases).",
      },
      queueSec: 5,
    })
  }

  /* ---- Portal deploys follow green main builds ---- */
  {
    const freezeStart = new Date(ACTIVE_FREEZE_START).getTime()
    const svcApprovers = ["u-004", "u-011", "u-018", "u-010"]
    // A green main build during the freeze, so the gate has something to block.
    {
      const key = "portal-build:during-freeze"
      seeds.push({
        key,
        pipelineId: "pl-portal-web-ci",
        at: now - 5.6 * HOUR,
        branch: "main",
        onDefault: true,
        trigger: { kind: "push", actorId: "u-017" },
        commit: {
          sha: shaFor(key),
          message: "fix(assistant): keep citations visible on narrow screens",
          authorId: "u-017",
        },
        queueSec: 8,
        plainMain: true,
      })
    }
    const mains = seeds
      .filter((s) => s.pipelineId === "pl-portal-web-ci" && s.plainMain)
      .sort((a, b) => a.at - b.at)
    const selected = mains.filter(
      (s, i) => i % 2 === 0 || s.key === "portal-build:during-freeze"
    )
    const bigRelease = [...selected]
      .reverse()
      .find((s) => s.at < freezeStart - 12 * HOUR)
    const rejectedCandidate = selected.find(
      (s) => s !== bigRelease && s.at < freezeStart - 6 * DAY
    )
    selected.forEach((ci) => {
      const at = ci.at + 16 * MIN
      if (at > now - 40 * MIN) return
      const actor = ci.trigger.actorId ?? "u-014"
      const approvers = svcApprovers.filter((u) => u !== actor).slice(0, 2)
      const frozen = at > freezeStart
      const roll = rng()
      const big = ci === bigRelease
      // One early candidate was turned down at the production gate.
      const rejected = ci === rejectedCandidate
      seeds.push({
        key: `portal-cd:${ci.key}`,
        pipelineId: "pl-portal-web-cd",
        at,
        branch: "main",
        onDefault: true,
        trigger: { kind: "upstream", actorId: actor },
        upstreamKey: ci.key,
        commit: ci.commit,
        links: big ? { changeNumber: "CHG0031117" } : undefined,
        failure: frozen
          ? {
              category: "Policy gate",
              defId: "verify",
              gateId: "gate-freeze-window",
              message:
                "Deployment blocked: Services · Production is inside the freeze window frz-quarter-close and this run has no exception.",
            }
          : !big && !rejected && roll < 0.1
            ? { category: "Infrastructure", defId: "deploy-staging" }
            : undefined,
        gateDecisions: {
          "approve-prod": rejected
            ? {
                status: "Rejected",
                by: [
                  {
                    userId: approvers[0],
                    comment:
                      "Checkout error rate on staging is above baseline. Hold until the regression is understood.",
                  },
                ],
                waitSec: int(rng, 12, 70) * 60,
              }
            : {
                status: "Approved",
                by: approvers.map((userId, n) => ({
                  userId,
                  comment:
                    n === 0
                      ? "Staging smoke and e2e green. Approved."
                      : undefined,
                })),
                waitSec: int(rng, 8, 95) * 60,
              },
        },
        queueSec: int(rng, 2, 9),
      })
    })
  }

  /* ---- Payments releases (pinned) ---- */
  {
    const payments: {
      d: number
      version: string
      branch: string
      message: string
      by: string
      approvers?: string[]
      change?: string
    }[] = [
      {
        d: 20.2,
        version: "v2.13.4",
        branch: "main",
        message: "release: v2.13.4 settlement cutoffs per merchant timezone",
        by: "u-011",
        approvers: ["u-004", "u-018"],
      },
      {
        d: 11.3,
        version: "v2.13.5",
        branch: "main",
        message: "release: v2.13.5 webhook clock-skew tolerance",
        by: "u-006",
        approvers: ["u-004", "u-011"],
      },
      {
        d: 3.1,
        version: "v2.14.0",
        branch: "main",
        message:
          "release: v2.14.0 partial refunds and per-merchant idempotency",
        by: "u-011",
        approvers: ["u-004", "u-018"],
      },
      {
        d: 0.052,
        version: "v2.14.1",
        branch: "hotfix/retry-handler-leak",
        message: "fix(retry): release buffers held by the retry handler",
        by: "u-011",
        change: "CHG0031118",
      },
    ]
    for (const p of payments) {
      const buildKey = `payments-build:${p.version}`
      const buildAt = now - p.d * DAY
      const commit: RunCommit = {
        sha: shaFor(buildKey),
        message: p.message,
        authorId: p.by,
      }
      seeds.push({
        key: buildKey,
        pipelineId: "pl-payments-svc-ci",
        at: buildAt,
        branch: p.branch,
        onDefault: true,
        trigger: { kind: "push", actorId: p.by },
        commit,
        version: p.version,
        queueSec: int(rng, 3, 14),
      })
      seeds.push({
        key: `payments-cd:${p.version}`,
        pipelineId: "pl-payments-svc-cd",
        at: buildAt + 21 * MIN,
        branch: p.branch,
        onDefault: true,
        trigger: { kind: "upstream", actorId: p.by },
        upstreamKey: buildKey,
        commit,
        version: p.version,
        links: p.change ? { changeNumber: p.change } : undefined,
        gateDecisions: p.approvers
          ? {
              "approve-prod": {
                status: "Approved",
                by: p.approvers.map((userId, n) => ({
                  userId,
                  comment:
                    n === 0
                      ? "PCI checklist complete, staging reconciliation matches. Approved."
                      : undefined,
                })),
                waitSec: int(rng, 20, 110) * 60,
              },
            }
          : undefined,
        queueSec: int(rng, 2, 8),
        // The hotfix has the change manager's approval and waits for a second.
        patch: p.approvers
          ? undefined
          : (run) => ({
              ...run,
              stages: run.stages.map((s) => ({
                ...s,
                jobs: s.jobs.map((j) =>
                  j.id === "approve-prod" && j.status === "Waiting approval"
                    ? {
                        ...j,
                        approvals: [
                          {
                            userId: "u-004",
                            status: "Approved" as const,
                            at: iso(now - 31 * MIN),
                            comment:
                              "Emergency change CHG0031118 authorised by the ECAB; freeze exception recorded.",
                          },
                        ],
                      }
                    : j
                ),
              })),
            }),
      })
    }
  }

  /* ---- In flight at NOW ---- */
  const live = (
    key: string,
    pipelineId: string,
    secondsAgo: number,
    queueSec: number,
    message: string,
    author: string,
    pr?: number,
    extra: Partial<Seed> = {}
  ) =>
    seeds.push({
      key,
      pipelineId,
      at: now - secondsAgo * 1000,
      branch: pr ? branchFor(message) : "main",
      onDefault: !pr,
      trigger: { kind: pr ? "pull_request" : "push", actorId: author },
      commit: { sha: shaFor(key), message, authorId: author },
      pr: pr ? { number: pr, title: message } : undefined,
      queueSec,
      live: true,
      ...extra,
    })
  live(
    "live:support-triage",
    "pl-support-triage-ci",
    205,
    11,
    "feat(router): route billing disputes to the refunds queue",
    "u-014",
    438
  )
  live(
    "live:agent-runtime",
    "pl-agent-runtime-ci",
    372,
    8,
    "fix(gateway): drain in-flight tool calls before shutdown",
    "u-010"
  )
  live(
    "live:portal-web",
    "pl-portal-web-ci",
    84,
    6,
    "fix(checkout): keep the saved card selected after SSO",
    "u-017",
    2139
  )
  live(
    "live:payments",
    "pl-payments-svc-ci",
    24,
    75,
    "test(it): pin wiremock latency to remove retry flake",
    "u-006",
    969
  )
  live(
    "live:it-helpdesk",
    "pl-it-helpdesk-ci",
    11,
    48,
    "fix(flows): wait for the identity provider mock before reset",
    "u-020",
    681
  )
  {
    const buildKey = "candidate-build:it-helpdesk:rc3"
    const commit: RunCommit = {
      sha: shaFor(buildKey),
      message: "feat(tools): hand off hardware requests to the catalog",
      authorId: "u-020",
    }
    seeds.push({
      key: buildKey,
      pipelineId: "pl-it-helpdesk-ci",
      at: now - 31 * MIN,
      branch: "main",
      onDefault: true,
      trigger: { kind: "push", actorId: "u-020" },
      commit,
      version: "v2.10.0-rc.3",
      queueSec: 7,
      bundle: true,
    })
    seeds.push({
      key: "live:it-helpdesk-cd",
      pipelineId: "pl-it-helpdesk-cd",
      at: now - 118 * 1000,
      branch: "main",
      onDefault: true,
      trigger: { kind: "upstream", actorId: "u-020" },
      upstreamKey: buildKey,
      commit,
      version: "v2.10.0-rc.3",
      queueSec: 4,
      live: true,
    })
  }

  return seeds.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))
}

/* -------------------------------------------------------------------------- */
/* Runs                                                                        */
/* -------------------------------------------------------------------------- */

const FIRST_RUN_NUMBER = 48_211

function buildRuns(): { runs: PipelineRun[]; seeds: Seed[] } {
  const seeds = buildSeeds()
  const idByKey = new Map(
    seeds.map((s, i) => [s.key, `run-${FIRST_RUN_NUMBER + i}`])
  )
  const numbers = new Map<string, number>()
  const numberByKey = new Map<string, number>()
  const attemptByKey = new Map<string, number>()
  const liveBusy = new Map<string, Set<number>>()

  const hooksFor = (seed: Seed): SimHooks => ({
    acquireRunner: (label, runId, jobId) => {
      const poolId = poolIdForLabel(label)
      const size = runnerSeedCounts[poolId] ?? 1
      if (!seed.live)
        // The last runner of each pool is reserved for odd states (offline, draining).
        return runnerIdFor(
          poolId,
          cicdHash(`${runId}:${jobId}`) % Math.max(1, size - 1)
        )
      const busy = liveBusy.get(poolId) ?? new Set<number>()
      liveBusy.set(poolId, busy)
      for (let i = 0; i < size - 1; i++)
        if (!busy.has(i)) {
          busy.add(i)
          return runnerIdFor(poolId, i)
        }
      return undefined
    },
    releaseRunner: (runnerId) => {
      if (!seed.live) return
      for (const [poolId, busy] of liveBusy)
        for (const i of busy)
          if (runnerIdFor(poolId, i) === runnerId) busy.delete(i)
    },
  })

  const runs = seeds.map((seed) => {
    const pipeline = getPipeline(seed.pipelineId)!
    const repo = getRepository(pipeline.repoId)!
    let number: number
    let attempt = 1
    if (seed.retryOfKey) {
      number = numberByKey.get(seed.retryOfKey)!
      attempt = (attemptByKey.get(seed.retryOfKey) ?? 1) + 1
    } else {
      number =
        (numbers.get(pipeline.id) ?? 60 + (cicdHash(pipeline.id) % 700)) + 1
      numbers.set(pipeline.id, number)
    }
    numberByKey.set(seed.key, number)
    attemptByKey.set(seed.key, attempt)
    const spec: RunSpec = {
      id: idByKey.get(seed.key)!,
      pipeline,
      number,
      attempt,
      retryOf: seed.retryOfKey ? idByKey.get(seed.retryOfKey) : undefined,
      trigger: {
        ...seed.trigger,
        upstreamRunId: seed.upstreamKey
          ? idByKey.get(seed.upstreamKey)
          : undefined,
      },
      branch: seed.branch,
      onDefaultBranch: seed.onDefault,
      commit: seed.commit,
      pullRequest: seed.pr,
      version: seed.version,
      links: seed.links,
      queuedAt: iso(seed.at),
      queueSec: seed.queueSec,
      failure: seed.failure,
      gateDecisions: seed.gateDecisions,
      requiredApprovals: Object.fromEntries(
        pipeline.stages
          .flatMap((s) => s.jobs)
          .filter((j) => j.manual && j.environmentId)
          .map((j) => [
            j.id,
            environmentSeeds.find((e) => e.id === j.environmentId)?.protection
              .requiredApprovals ?? 1,
          ])
      ),
      skipped: seed.skipped,
      durationScale: seed.scale ?? 1,
    }
    const hooks = hooksFor(seed)
    let run = instantiateRun(spec, repo.language)
    if (seed.cancelAtSec !== undefined) {
      run = advanceRun(run, seed.queueSec + seed.cancelAtSec, hooks)
      run = cancelRunTransition(run).run
    } else {
      run = advanceRun(run, (now - seed.at) / 1000, hooks)
    }
    return seed.patch ? seed.patch(run) : run
  })
  return { runs, seeds }
}

/* -------------------------------------------------------------------------- */
/* Artifacts                                                                   */
/* -------------------------------------------------------------------------- */

const vulnPool: Record<
  string,
  {
    id: string
    pkg: string
    installed: string
    fixed?: string
    title: string
  }[]
> = {
  Python: [
    {
      id: "CVE-2026-21840",
      pkg: "urllib3",
      installed: "2.2.1",
      fixed: "2.2.4",
      title: "Proxy-Authorization header leaked on cross-origin redirect",
    },
    {
      id: "CVE-2026-10432",
      pkg: "jinja2",
      installed: "3.1.4",
      fixed: "3.1.6",
      title: "Sandbox escape through attribute filter",
    },
    {
      id: "CVE-2025-66412",
      pkg: "cryptography",
      installed: "44.0.0",
      fixed: "44.0.2",
      title: "NULL dereference when loading malformed PKCS#12",
    },
    {
      id: "CVE-2026-18877",
      pkg: "pydantic",
      installed: "2.9.2",
      fixed: "2.10.1",
      title: "Regular expression denial of service in URL validation",
    },
    {
      id: "CVE-2025-58210",
      pkg: "libexpat1",
      installed: "2.6.2-1",
      title: "Stack exhaustion on deeply nested entities",
    },
    {
      id: "CVE-2026-23011",
      pkg: "tornado",
      installed: "6.4.1",
      fixed: "6.4.3",
      title: "Excessive logging of malformed multipart bodies",
    },
  ],
  Go: [
    {
      id: "CVE-2026-22871",
      pkg: "golang.org/x/net",
      installed: "0.38.0",
      fixed: "0.41.0",
      title: "HTTP/2 rapid reset variant bypasses stream limit",
    },
    {
      id: "CVE-2025-61102",
      pkg: "golang.org/x/crypto",
      installed: "0.36.0",
      fixed: "0.39.0",
      title: "ssh: unbounded memory on malformed key exchange",
    },
    {
      id: "CVE-2026-13390",
      pkg: "google.golang.org/grpc",
      installed: "1.71.0",
      fixed: "1.73.1",
      title: "Authority header confusion in xDS routing",
    },
  ],
  TypeScript: [
    {
      id: "CVE-2026-19053",
      pkg: "next",
      installed: "16.3.1",
      fixed: "16.4.2",
      title: "Cache poisoning through crafted RSC headers",
    },
    {
      id: "CVE-2026-14420",
      pkg: "undici",
      installed: "7.9.0",
      fixed: "7.11.1",
      title: "Insufficiently random multipart boundary",
    },
    {
      id: "CVE-2025-64118",
      pkg: "cross-spawn",
      installed: "7.0.3",
      fixed: "7.0.6",
      title: "Regular expression denial of service",
    },
    {
      id: "CVE-2026-20977",
      pkg: "sharp",
      installed: "0.34.1",
      fixed: "0.34.4",
      title: "Heap overflow in bundled libwebp",
    },
    {
      id: "CVE-2025-59731",
      pkg: "zlib1g",
      installed: "1:1.3.1-1",
      title: "Integer overflow in inflateCopy",
    },
  ],
  Kotlin: [
    {
      id: "CVE-2026-17264",
      pkg: "io.netty:netty-codec-http2",
      installed: "4.1.118",
      fixed: "4.1.124",
      title: "Unbounded CONTINUATION frames exhaust memory",
    },
    {
      id: "CVE-2026-11873",
      pkg: "com.fasterxml.jackson.core:jackson-databind",
      installed: "2.18.2",
      fixed: "2.18.5",
      title: "Deeply nested arrays cause stack overflow",
    },
    {
      id: "CVE-2025-62290",
      pkg: "org.postgresql:postgresql",
      installed: "42.7.4",
      fixed: "42.7.7",
      title: "Channel binding downgrade with SCRAM",
    },
    {
      id: "CVE-2026-15502",
      pkg: "ch.qos.logback:logback-core",
      installed: "1.5.12",
      fixed: "1.5.19",
      title: "Arbitrary file write via conditional configuration",
    },
  ],
}
vulnPool.HCL = vulnPool.Go

const sbomPool: Record<string, SbomComponent[]> = {
  Python: [
    { name: "langgraph", version: "0.6.4", license: "MIT", type: "framework" },
    {
      name: "langchain-core",
      version: "0.3.72",
      license: "MIT",
      type: "framework",
    },
    { name: "pydantic", version: "2.10.1", license: "MIT", type: "library" },
    {
      name: "httpx",
      version: "0.28.1",
      license: "BSD-3-Clause",
      type: "library",
    },
    {
      name: "opentelemetry-sdk",
      version: "1.38.0",
      license: "Apache-2.0",
      type: "library",
    },
    {
      name: "uvicorn",
      version: "0.35.0",
      license: "BSD-3-Clause",
      type: "library",
    },
    {
      name: "cryptography",
      version: "44.0.2",
      license: "Apache-2.0",
      type: "library",
    },
    { name: "python", version: "3.13.7", license: "PSF-2.0", type: "os" },
    {
      name: "debian",
      version: "13.1",
      license: "GPL-2.0-or-later",
      type: "os",
    },
  ],
  Go: [
    {
      name: "google.golang.org/grpc",
      version: "1.73.1",
      license: "Apache-2.0",
      type: "framework",
    },
    {
      name: "go.opentelemetry.io/otel",
      version: "1.38.0",
      license: "Apache-2.0",
      type: "library",
    },
    {
      name: "golang.org/x/net",
      version: "0.41.0",
      license: "BSD-3-Clause",
      type: "library",
    },
    {
      name: "github.com/jackc/pgx/v5",
      version: "5.7.5",
      license: "MIT",
      type: "library",
    },
    {
      name: "github.com/prometheus/client_golang",
      version: "1.22.0",
      license: "Apache-2.0",
      type: "library",
    },
    {
      name: "distroless/static",
      version: "nonroot",
      license: "Apache-2.0",
      type: "os",
    },
  ],
  TypeScript: [
    { name: "next", version: "16.4.3", license: "MIT", type: "framework" },
    { name: "react", version: "19.3.1", license: "MIT", type: "framework" },
    {
      name: "@tanstack/react-query",
      version: "5.90.2",
      license: "MIT",
      type: "library",
    },
    { name: "zod", version: "4.1.5", license: "MIT", type: "library" },
    { name: "undici", version: "7.11.1", license: "MIT", type: "library" },
    {
      name: "sharp",
      version: "0.34.4",
      license: "Apache-2.0",
      type: "library",
    },
    { name: "node", version: "24.9.0", license: "MIT", type: "os" },
    { name: "alpine", version: "3.22", license: "MIT", type: "os" },
  ],
  Kotlin: [
    {
      name: "io.ktor:ktor-server-core",
      version: "3.3.1",
      license: "Apache-2.0",
      type: "framework",
    },
    {
      name: "org.jetbrains.exposed:exposed-core",
      version: "0.61.0",
      license: "Apache-2.0",
      type: "library",
    },
    {
      name: "org.postgresql:postgresql",
      version: "42.7.7",
      license: "BSD-2-Clause",
      type: "library",
    },
    {
      name: "io.micrometer:micrometer-core",
      version: "1.15.4",
      license: "Apache-2.0",
      type: "library",
    },
    {
      name: "ch.qos.logback:logback-classic",
      version: "1.5.19",
      license: "EPL-1.0",
      type: "library",
    },
    {
      name: "eclipse-temurin",
      version: "21.0.9-jre",
      license: "GPL-2.0-with-classpath-exception",
      type: "os",
    },
  ],
}
sbomPool.HCL = sbomPool.Go

const sizeRange: Record<string, [number, number]> = {
  Python: [182, 420],
  Go: [38, 62],
  TypeScript: [208, 262],
  Kotlin: [288, 344],
  HCL: [20, 30],
}

function vulnerabilitiesFor(rng: Rng, lang: string, ageDays: number) {
  const pool = vulnPool[lang] ?? vulnPool.Python
  const count = weighted(rng, [
    [0, 30],
    [1, 26],
    [2, 20],
    [3, 14],
    [4, 10],
  ])
  // Fisher-Yates: one rng draw per element. A random sort comparator is called
  // a different number of times by each JS engine, which would desynchronise
  // the rng stream between the server render and the browser.
  const shuffled = [...pool]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  const picked = shuffled.slice(0, Math.min(count, pool.length))
  return picked.map((v): Vulnerability => {
    const severity = weighted<VulnerabilitySeverity>(rng, [
      ["Low", 34],
      ["Medium", 44],
      ["High", 22],
    ])
    const status = weighted<VulnerabilityStatus>(rng, [
      ["Open", v.fixed ? 62 : 30],
      ["Accepted risk", v.fixed ? 10 : 60],
      ["Fixed", v.fixed && ageDays > 6 ? 28 : 0],
    ])
    return {
      id: v.id,
      package: v.pkg,
      installedVersion: v.installed,
      fixedVersion: v.fixed,
      severity,
      status,
      title: v.title,
    }
  })
}

function sbomFor(rng: Rng, lang: string, type: ArtifactType) {
  const sample = sbomPool[lang] ?? sbomPool.Python
  const base: Record<string, [number, number]> = {
    Python: [184, 262],
    Go: [58, 92],
    TypeScript: [880, 1320],
    Kotlin: [138, 204],
    HCL: [20, 40],
  }
  const [lo, hi] = base[lang] ?? base.Python
  const components =
    type === "Container image"
      ? int(rng, lo, hi)
      : Math.max(6, Math.round(int(rng, lo, hi) / 6))
  const shares: [string, number][] = [
    ["MIT", 0.46],
    ["Apache-2.0", 0.27],
    ["BSD-3-Clause", 0.11],
    ["ISC", 0.06],
    ["MPL-2.0", 0.03],
    [lang === "Python" ? "PSF-2.0" : "BSD-2-Clause", 0.04],
    ["GPL-2.0-or-later", 0.02],
  ]
  let left = components
  const licenses = shares.map(([license, share], i) => {
    const count =
      i === shares.length - 1
        ? left
        : Math.min(left, Math.round(components * share))
    left -= count
    return { license, count }
  })
  return {
    format:
      type === "Container image"
        ? ("SPDX 2.3" as const)
        : ("CycloneDX 1.6" as const),
    components,
    licenses: licenses.filter((l) => l.count > 0),
    sample,
  }
}

function buildArtifacts(runs: PipelineRun[], seeds: Seed[]): Artifact[] {
  const out: Artifact[] = []
  const portalSeq = new Map<string, number>()
  runs.forEach((run, index) => {
    const seed = seeds[index]
    const pipeline = getPipeline(run.pipelineId)!
    const repo = getRepository(run.repoId)!
    const jobs = runJobs(run)
    const sha7 = run.commit.sha.slice(0, 7)
    const add = (
      type: ArtifactType,
      name: string,
      version: string,
      job: RunJob,
      tags: string[]
    ) => {
      const id = `art-${String(out.length + 1).padStart(4, "0")}`
      const rng = createRng(cicdHash(`artifact:${run.id}:${type}:${name}`))
      const createdAt = runTimeAt(
        run,
        (job.startOffsetSec ?? 0) + job.durationSec
      )
      const ageDays = (now - new Date(createdAt).getTime()) / DAY
      const [lo, hi] = sizeRange[repo.language]
      const sizeBytes =
        type === "Container image"
          ? int(rng, lo * 1000, hi * 1000) * 1024
          : type === "Model bundle"
            ? int(rng, 4_200, 18_400) * 1024
            : type === "Helm chart"
              ? int(rng, 24, 41) * 1024
              : int(rng, 96, 430) * 1024
      const signed = type === "Container image" ? !chance(rng, 0.035) : true
      const github = repo.provider === "GitHub"
      const released = /^v?\d+\.\d+\.\d+$/.test(version)
      out.push({
        id,
        type,
        name,
        version,
        tags,
        digest: `sha256:${
          type === "Container image"
            ? imageDigestFor(run.commit.sha)
            : imageDigestFor(`${run.commit.sha}:${type}:${name}`)
        }`,
        sizeBytes,
        repoId: repo.id,
        pipelineId: pipeline.id,
        runId: run.id,
        sha: run.commit.sha,
        createdAt,
        signed,
        signer: signed
          ? github
            ? `sigstore keyless · github-actions (${repo.fullName})`
            : "cosign key · sec-cosign-key"
          : undefined,
        slsaLevel: signed ? (github ? 3 : 2) : 1,
        builder: github
          ? "github-actions/attest-build-provenance@v3"
          : repo.provider === "GitLab"
            ? "gitlab-runner slsa-provenance 1.0"
            : "bitbucket-pipelines in-toto attestor",
        sbom: sbomFor(rng, repo.language, type),
        vulnerabilities:
          type === "Container image"
            ? vulnerabilitiesFor(rng, repo.language, ageDays)
            : [],
        deployedEnvIds: [],
        pulls30d: int(rng, 2, 40) + (released ? int(rng, 60, 900) : 0),
        expiresAt: released
          ? undefined
          : iso(
              new Date(createdAt).getTime() +
                pipeline.retention.artifactsDays * DAY
            ),
        quarantined: false,
      })
      run.artifactIds.push(id)
    }

    const publish = jobs.find(
      (j) => j.kind === "publish" && j.status === "Succeeded"
    )
    if (publish) {
      let version = seed.version
      if (!version) {
        if (repo.id === "repo-portal-web") {
          const d = new Date(run.queuedAt)
          const month = `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}`
          const n = (portalSeq.get(month) ?? 0) + 1
          portalSeq.set(month, n)
          version = `${month}.${n}`
        } else version = `main-${sha7}`
      }
      run.version = version
      add("Container image", imageNameFor(repo.id), version, publish, [
        version,
        sha7,
      ])
      if (seed.bundle)
        add("Model bundle", `${repo.name}-bundle`, version, publish, [
          version,
          "prompts",
          "graph",
          "eval-snapshot",
        ])
    }
    if (pipeline.kind === "Release") {
      const targets: Record<string, [ArtifactType, string]> = {
        wheel: ["Python wheel", "agentops-runtime"],
        npm: ["npm package", "@agentops/runtime-client"],
        helm: ["Helm chart", "agent-runtime"],
      }
      for (const j of jobs)
        if (j.kind === "package" && j.status === "Succeeded" && j.matrixValue) {
          const [type, name] = targets[j.matrixValue]
          add(type, name, run.version ?? sha7, j, [
            run.version ?? sha7,
            "latest",
          ])
        }
    }
  })

  // The payments build that had to be rolled back carries the critical CVE.
  const bad = out.find(
    (a) => a.repoId === "repo-payments-svc" && a.version === "v2.14.0"
  )
  if (bad) {
    bad.vulnerabilities = [
      {
        id: "CVE-2026-31337",
        package: "libssl3",
        installedVersion: "3.0.13-1~deb12u1",
        fixedVersion: "3.0.16-1~deb12u1",
        severity: "Critical",
        status: "Open",
        title: "Remote code execution in TLS 1.3 session ticket handling",
      },
      {
        id: "CVE-2026-17264",
        package: "io.netty:netty-codec-http2",
        installedVersion: "4.1.118",
        fixedVersion: "4.1.124",
        severity: "High",
        status: "Open",
        title: "Unbounded CONTINUATION frames exhaust memory",
      },
      ...bad.vulnerabilities
        .filter((v) => v.id !== "CVE-2026-17264")
        .slice(0, 2),
    ]
    bad.quarantined = true
    bad.quarantineReason =
      "Quarantined after CVE-2026-31337 was published against the base image; production was rolled back under CHG0031106."
  }
  // A portal build ships a critical finding that security accepted for a week.
  const portal = [...out]
    .reverse()
    .find((a) => a.repoId === "repo-portal-web" && a.type === "Container image")
  if (portal)
    portal.vulnerabilities = [
      {
        id: "CVE-2026-20977",
        package: "sharp",
        installedVersion: "0.34.1",
        fixedVersion: "0.34.4",
        severity: "Critical",
        status: "Accepted risk",
        title: "Heap overflow in bundled libwebp",
      },
      ...portal.vulnerabilities.filter((v) => v.id !== "CVE-2026-20977"),
    ]
  return out
}

/* -------------------------------------------------------------------------- */
/* Deployments                                                                 */
/* -------------------------------------------------------------------------- */

/** Rollout strategy a repository uses in an environment. */
export function strategyFor(
  env: Pick<CicdEnvironment, "tier" | "lane">,
  repoId: string
): DeployStrategy {
  if (env.tier === "shadow") return "Recreate"
  if (env.tier !== "production") return "Rolling"
  if (env.lane === "Agents") return "Canary"
  return repoId === "repo-portal-web" ? "Blue-green" : "Rolling"
}

/**
 * Deployment records implied by a run's deploy jobs: one per deploy job that
 * has started, plus one in "Waiting approval" for the deploy job behind a gate
 * that is waiting. Ids of deployments already known for the run are kept, so
 * the engine can call this after every tick and upsert the result.
 */
export function deploymentsForRun(
  run: PipelineRun,
  opts: {
    artifact?: Pick<Artifact, "id" | "version" | "sha">
    environments: Pick<CicdEnvironment, "id" | "tier" | "lane">[]
    existing: CicdDeployment[]
    nextId: () => string
  }
): CicdDeployment[] {
  if (!opts.artifact) return []
  const jobs = runJobs(run)
  const out: CicdDeployment[] = []
  for (const job of jobs) {
    if (job.kind !== "deploy" || !job.environmentId) continue
    // Carried over by a failed-only rerun: the earlier attempt owns the record.
    if (job.reusedFromRunId) continue
    const env = opts.environments.find((e) => e.id === job.environmentId)
    if (!env) continue
    const gate = jobs.find((g) => g.manual && job.needs.includes(g.id))
    let status: CicdDeploymentStatus | undefined
    switch (job.status) {
      case "Running":
      case "Queued":
        status = "In progress"
        break
      case "Succeeded":
        status = "Succeeded"
        break
      case "Failed":
        status = "Failed"
        break
      case "Canceled":
        status = "Canceled"
        break
      case "Pending":
        if (gate?.status === "Waiting approval") status = "Waiting approval"
        // Approved and about to be picked up by a runner.
        else if (gate?.status === "Succeeded") status = "In progress"
        break
      case "Skipped":
        if (gate && (gate.status === "Failed" || gate.status === "Canceled"))
          status = "Canceled"
        break
    }
    if (!status) continue
    const known = opts.existing.find(
      (d) => d.runId === run.id && d.jobId === job.id
    )
    const requestedOffset = gate?.startOffsetSec ?? job.startOffsetSec ?? 0
    const done = status !== "In progress" && status !== "Waiting approval"
    const endOffset =
      job.startOffsetSec !== undefined
        ? job.startOffsetSec + job.elapsedSec
        : (gate?.startOffsetSec ?? 0) + (gate?.elapsedSec ?? 0)
    out.push({
      id: known?.id ?? opts.nextId(),
      envId: env.id,
      repoId: run.repoId,
      runId: run.id,
      jobId: job.id,
      gateJobId: gate?.id,
      pipelineId: run.pipelineId,
      artifactId: opts.artifact.id,
      version: opts.artifact.version,
      sha: opts.artifact.sha,
      status,
      strategy: strategyFor(env, run.repoId),
      deployedById: run.trigger.actorId ?? run.commit.authorId,
      approvals: (gate?.approvals ?? []).map((a) => ({ ...a })),
      requiredApprovals: gate?.requiredApprovals ?? 0,
      startedAt: runTimeAt(run, requestedOffset),
      finishedAt: done ? runTimeAt(run, endOffset) : undefined,
      durationSec: Math.round(job.elapsedSec),
      progressPct:
        status === "Succeeded"
          ? 100
          : status === "In progress" && job.durationSec > 0
            ? Math.min(99, Math.round((job.elapsedSec / job.durationSec) * 100))
            : 0,
      commitsIncluded: known?.commitsIncluded ?? 1,
      changeNumber:
        env.tier === "production" ? run.links.changeNumber : undefined,
      releaseId: run.links.releaseId,
      rollbackOf: known?.rollbackOf,
      note: known?.note,
    })
  }
  return out
}

/** Moment a deployment took effect, for ordering. */
export const deploymentTime = (d: CicdDeployment) => d.finishedAt ?? d.startedAt

/**
 * Commits shipped by deploying `artifactId`: builds of the repo published
 * after the artifact the environment ran before, up to this one. At least 1.
 */
export function commitsIncludedFor(
  deployment: Pick<
    CicdDeployment,
    "envId" | "repoId" | "artifactId" | "startedAt"
  >,
  allDeployments: CicdDeployment[],
  allArtifacts: Artifact[]
) {
  const previous = allDeployments
    .filter(
      (d) =>
        d.envId === deployment.envId &&
        d.repoId === deployment.repoId &&
        d.status !== "Waiting approval" &&
        d.status !== "Canceled" &&
        d.startedAt < deployment.startedAt
    )
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
  const images = allArtifacts
    .filter(
      (a) => a.repoId === deployment.repoId && a.type === "Container image"
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const to = images.findIndex((a) => a.id === deployment.artifactId)
  const from = previous
    ? images.findIndex((a) => a.id === previous.artifactId)
    : -1
  if (to < 0) return 1
  if (from < 0) return Math.min(12, Math.max(1, to + 1))
  return Math.max(1, Math.abs(to - from))
}

function buildDeployments(
  runs: PipelineRun[],
  allArtifacts: Artifact[]
): CicdDeployment[] {
  const firstImage = (runId?: string) =>
    allArtifacts.find((a) => a.runId === runId && a.type === "Container image")
  let temp = 0
  const drafts: CicdDeployment[] = []
  for (const run of runs) {
    const artifact = firstImage(run.id) ?? firstImage(run.trigger.upstreamRunId)
    if (!run.version && artifact) run.version = artifact.version
    if (artifact && artifact.runId !== run.id)
      run.sourceArtifactId = artifact.id
    drafts.push(
      ...deploymentsForRun(run, {
        artifact,
        environments: environmentSeeds,
        existing: [],
        nextId: () => `tmp-${temp++}`,
      })
    )
  }

  const paymentsImage = (version: string) =>
    allArtifacts.find(
      (a) => a.repoId === "repo-payments-svc" && a.version === version
    )
  const env = (id: string) => environmentSeeds.find((e) => e.id === id)!

  // Payments v2.14.0 reached production and was rolled back the next morning.
  const rolledBack = drafts.find(
    (d) =>
      d.envId === "env-svc-prod" &&
      d.repoId === "repo-payments-svc" &&
      d.version === "v2.14.0" &&
      d.status === "Succeeded"
  )
  const previous = paymentsImage("v2.13.5")
  if (rolledBack && previous) {
    rolledBack.status = "Rolled back"
    rolledBack.note =
      "Rolled back after CVE-2026-31337 was published against the base image."
    const startedAt = iso(now - 2.18 * DAY)
    drafts.push({
      id: `tmp-${temp++}`,
      envId: "env-svc-prod",
      repoId: "repo-payments-svc",
      pipelineId: "pl-payments-svc-cd",
      artifactId: previous.id,
      version: previous.version,
      sha: previous.sha,
      status: "Succeeded",
      strategy: "Rolling",
      deployedById: "u-018",
      approvals: [
        {
          userId: "u-004",
          status: "Approved",
          at: iso(now - 2.19 * DAY),
          comment: "Emergency rollback authorised under CHG0031106.",
        },
        { userId: "u-011", status: "Approved", at: iso(now - 2.185 * DAY) },
      ],
      requiredApprovals: 2,
      startedAt,
      finishedAt: iso(now - 2.18 * DAY + 172_000),
      durationSec: 172,
      progressPct: 100,
      commitsIncluded: 1,
      rollbackOf: rolledBack.id,
      changeNumber: "CHG0031106",
      note: "Emergency rollback of payments-svc v2.14.0 to v2.13.5.",
    })
  }

  // Candidates mirrored into shadow by hand from the Environments page.
  const shadow = (repoId: string, daysBack: number, by: string) => {
    const image = [...allArtifacts]
      .reverse()
      .find(
        (a) =>
          a.repoId === repoId &&
          a.type === "Container image" &&
          new Date(a.createdAt).getTime() < now - daysBack * DAY
      )
    if (!image) return
    const startedAt = iso(now - daysBack * DAY + 40 * MIN)
    drafts.push({
      id: `tmp-${temp++}`,
      envId: "env-agents-shadow",
      repoId,
      artifactId: image.id,
      version: image.version,
      sha: image.sha,
      status: "Succeeded",
      strategy: strategyFor(env("env-agents-shadow"), repoId),
      deployedById: by,
      approvals: [],
      requiredApprovals: 0,
      startedAt,
      finishedAt: iso(new Date(startedAt).getTime() + 96_000),
      durationSec: 96,
      progressPct: 100,
      commitsIncluded: 1,
      note: "Mirroring production traffic to compare against the live version.",
    })
  }
  shadow("repo-support-triage", 4.6, "u-002")
  shadow("repo-change-risk", 1.4, "u-004")

  const sorted = drafts.sort(
    (a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id)
  )
  const idMap = new Map<string, string>()
  sorted.forEach((d, i) =>
    idMap.set(d.id, `dep-${String(i + 1).padStart(4, "0")}`)
  )
  const final = sorted.map((d) => ({
    ...d,
    id: idMap.get(d.id)!,
    rollbackOf: d.rollbackOf ? idMap.get(d.rollbackOf) : undefined,
  }))
  for (const d of final)
    d.commitsIncluded = commitsIncludedFor(d, final, allArtifacts)
  return final
}

/* -------------------------------------------------------------------------- */
/* Assembly                                                                    */
/* -------------------------------------------------------------------------- */

/** Latest Succeeded deployment into an environment. */
export function currentDeploymentFor(
  envId: string,
  list: CicdDeployment[] = cicdDeployments
): CicdDeployment | undefined {
  return list
    .filter((d) => d.envId === envId && d.status === "Succeeded")
    .sort((a, b) => deploymentTime(b).localeCompare(deploymentTime(a)))[0]
}

/** Latest Succeeded deployment of every repository in an environment. */
export function currentDeploymentsByRepo(
  envId: string,
  list: CicdDeployment[] = cicdDeployments
): CicdDeployment[] {
  const latest = new Map<string, CicdDeployment>()
  for (const d of list) {
    if (d.envId !== envId || d.status !== "Succeeded") continue
    const seen = latest.get(d.repoId)
    if (!seen || deploymentTime(d) > deploymentTime(seen))
      latest.set(d.repoId, d)
  }
  return [...latest.values()].sort((a, b) => a.repoId.localeCompare(b.repoId))
}

function assemble() {
  const { runs, seeds } = buildRuns()
  const allArtifacts = buildArtifacts(runs, seeds)
  const deployments = buildDeployments(runs, allArtifacts)
  for (const run of runs) {
    const own = deployments.filter((d) => d.runId === run.id)
    run.deploymentIds = own.map((d) => d.id)
    run.deploymentId = own[own.length - 1]?.id
  }
  const envs: CicdEnvironment[] = environmentSeeds.map((e) => ({
    ...e,
    currentDeploymentId: currentDeploymentFor(e.id, deployments)?.id,
  }))
  for (const e of envs)
    for (const d of currentDeploymentsByRepo(e.id, deployments)) {
      const artifact = allArtifacts.find((a) => a.id === d.artifactId)
      if (artifact && !artifact.deployedEnvIds.includes(e.id)) {
        artifact.deployedEnvIds.push(e.id)
        artifact.expiresAt = undefined
      }
    }
  return {
    // Newest first, the order every list shows.
    runs: [...runs].reverse(),
    artifacts: [...allArtifacts].reverse(),
    deployments: [...deployments].reverse(),
    envs,
  }
}

const built = assemble()

/** Every seeded pipeline run, newest first. */
export const pipelineRuns: PipelineRun[] = built.runs
/** Every published artifact, newest first. */
export const artifacts: Artifact[] = built.artifacts
/** Every deployment, newest first. */
export const cicdDeployments: CicdDeployment[] = built.deployments
/** Deployment environments in lane order. */
export const cicdEnvironments: CicdEnvironment[] = built.envs

/**
 * Run ids the client engine will hand out next. Record routes prerender a
 * page for each so a run started in the session opens at `/cicd/runs/<id>`
 * (resolved from the client store) instead of the 404 page.
 */
export const CICD_SESSION_RUN_SLOTS = 30

export function reservedRunIds(count = CICD_SESSION_RUN_SLOTS) {
  const max = pipelineRuns.reduce(
    (m, r) => Math.max(m, Number(r.id.slice(4)) || 0),
    0
  )
  return Array.from({ length: count }, (_, i) => `run-${max + 1 + i}`)
}

export function getPipelineRun(id?: string) {
  return pipelineRuns.find((r) => r.id === id)
}

/** The CD run that shipped an agent release (`rel-` id), newest first. */
export function pipelineRunForRelease(releaseId: string) {
  return pipelineRuns.find((r) => r.links.releaseId === releaseId)
}
export function getArtifact(id?: string) {
  return artifacts.find((a) => a.id === id)
}
export function getCicdDeployment(id?: string) {
  return cicdDeployments.find((d) => d.id === id)
}
export function getCicdEnvironment(id?: string) {
  return cicdEnvironments.find((e) => e.id === id)
}

export function runsForPipeline(
  pipelineId: string,
  list: PipelineRun[] = pipelineRuns
) {
  return list.filter((r) => r.pipelineId === pipelineId)
}

export function deploymentsForEnvironment(
  envId: string,
  list: CicdDeployment[] = cicdDeployments
) {
  return list.filter((d) => d.envId === envId)
}

export function artifactsForRepo(repoId: string, list: Artifact[] = artifacts) {
  return list.filter((a) => a.repoId === repoId)
}

/** Open (not Fixed, not accepted) findings on an artifact by severity. */
export function openVulnerabilityCounts(
  artifact: Pick<Artifact, "vulnerabilities">
) {
  const counts: Record<VulnerabilitySeverity, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  }
  for (const v of artifact.vulnerabilities)
    if (v.status === "Open") counts[v.severity]++
  return counts
}

/** Worst severity among an artifact's open findings. */
export function worstOpenSeverity(
  artifact: Pick<Artifact, "vulnerabilities">
): VulnerabilitySeverity | undefined {
  const c = openVulnerabilityCounts(artifact)
  return (["Critical", "High", "Medium", "Low"] as const).find((s) => c[s] > 0)
}

/** Environments grouped by lane, each in promotion order. */
export function environmentLanes(list: CicdEnvironment[] = cicdEnvironments) {
  const lanes = new Map<string, CicdEnvironment[]>()
  for (const e of list) lanes.set(e.lane, [...(lanes.get(e.lane) ?? []), e])
  return [...lanes.entries()].map(([lane, environments]) => ({
    lane: lane as CicdEnvironment["lane"],
    environments: environments.sort((a, b) => a.order - b.order),
  }))
}

/** Repositories that have ever deployed into an environment's lane. */
export function repositoriesForLane(
  lane: CicdEnvironment["lane"],
  envs: CicdEnvironment[] = cicdEnvironments,
  deployments: CicdDeployment[] = cicdDeployments
) {
  const envIds = new Set(envs.filter((e) => e.lane === lane).map((e) => e.id))
  const repoIds = new Set(
    deployments.filter((d) => envIds.has(d.envId)).map((d) => d.repoId)
  )
  return repositories.filter((r) => repoIds.has(r.id))
}
