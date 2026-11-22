/**
 * Delivery controls: policy gates, secrets and variables, freeze windows and
 * the compliance posture derived from them. Gate statistics are computed from
 * the runs (a gate "blocked" a run when the run's failure names it), so the
 * Controls page and the run records cannot disagree.
 */

import { pipelines, repositories } from "./cicd-core"
import {
  ACTIVE_FREEZE_START,
  artifacts,
  cicdDeployments,
  cicdEnvironments,
  currentDeploymentsByRepo,
  pipelineRuns,
} from "./cicd-runs"
import { runJobs } from "./cicd-sim"
import { getTestProfile } from "./cicd-test-catalog"
import type {
  Artifact,
  CicdDeployment,
  CicdEnvironment,
  CicdFreezeWindow,
  CicdSecret,
  EnvironmentTier,
  GateEnforcement,
  GateEvaluation,
  JobKind,
  Pipeline,
  PipelineRun,
  PolicyGate,
  Repository,
} from "./cicd-types"
import { clock, daysAgo, daysFromNow, NOW } from "./seed"

const DAY = 86_400_000

/* -------------------------------------------------------------------------- */
/* Policy gates                                                                */
/* -------------------------------------------------------------------------- */

type GateSeed = Omit<
  PolicyGate,
  "passRate30d" | "blockedRuns30d" | "recentEvaluations"
>

const enforce = (
  production: GateEnforcement,
  staging: GateEnforcement,
  development: GateEnforcement,
  shadow: GateEnforcement = staging
): Record<EnvironmentTier, GateEnforcement> => ({
  production,
  staging,
  development,
  shadow,
})

const gateSeeds: GateSeed[] = [
  {
    id: "gate-vuln-critical",
    name: "No open critical vulnerabilities",
    category: "Security",
    description:
      "Image scans must report zero open CRITICAL findings. HIGH findings warn and open a ticket for the owning team.",
    rule: 'deny if count(vulnerabilities[severity == "CRITICAL" and status == "open"]) > 0',
    enforcement: enforce("enforce", "enforce", "warn"),
    evaluatedIn: ["scan"],
    ownerId: "u-009",
    exemptions: [
      {
        id: "exm-001",
        targetId: "repo-portal-web",
        reason:
          "CVE-2026-20977 in sharp is not reachable: image resizing runs in a sandboxed worker. Accepted until the 0.34.4 upgrade lands.",
        grantedById: "u-009",
        expiresAt: daysFromNow(6),
      },
    ],
    updatedAt: daysAgo(12),
  },
  {
    id: "gate-secrets-scan",
    name: "No secrets in the diff",
    category: "Security",
    description:
      "Every push is scanned for credentials. A finding fails the run and the secret must be rotated before merging.",
    rule: "deny if count(gitleaks.findings) > 0",
    enforcement: enforce("enforce", "enforce", "enforce"),
    evaluatedIn: ["scan"],
    ownerId: "u-009",
    exemptions: [],
    updatedAt: daysAgo(88),
  },
  {
    id: "gate-signed-artifact",
    name: "Signed artifacts only",
    category: "Security",
    description:
      "Deploy pipelines verify the image signature against the CI workload identity before anything is rolled out.",
    rule: "deny if not cosign.verified(image, identity = ci_workload_identity)",
    enforcement: enforce("enforce", "enforce", "off", "enforce"),
    evaluatedIn: ["verify"],
    ownerId: "u-009",
    exemptions: [],
    updatedAt: daysAgo(40),
  },
  {
    id: "gate-coverage",
    name: "Coverage threshold",
    category: "Quality",
    description:
      "Default-branch line coverage must stay at or above the repository threshold. Below it the run warns; pull requests that lower it are flagged for review.",
    rule: "warn if coverage.line < repository.coverage_threshold",
    enforcement: enforce("warn", "warn", "warn"),
    evaluatedIn: ["test"],
    ownerId: "u-014",
    exemptions: [],
    updatedAt: daysAgo(31),
  },
  {
    id: "gate-eval-threshold",
    name: "Eval composite at or above 85",
    category: "Quality",
    description:
      "Agent builds must clear the release threshold on their golden dataset with no regressions against the baseline run.",
    rule: "deny if eval.composite < 85 or eval.regressions > 0",
    enforcement: enforce("enforce", "enforce", "warn"),
    evaluatedIn: ["eval"],
    ownerId: "u-018",
    exemptions: [],
    updatedAt: daysAgo(18),
  },
  {
    id: "gate-license-allowlist",
    name: "License allowlist",
    category: "Compliance",
    description:
      "Dependencies must carry a license on the approved list. Copyleft licenses that reach a shipped image are blocked.",
    rule: "deny if any(sbom.components[license not in allowlist])",
    enforcement: enforce("enforce", "warn", "warn"),
    evaluatedIn: ["scan"],
    ownerId: "u-019",
    exemptions: [],
    updatedAt: daysAgo(64),
  },
  {
    id: "gate-provenance",
    name: "Build provenance SLSA 2 or higher",
    category: "Compliance",
    description:
      "Artifacts must carry a verifiable provenance attestation from a trusted builder before they reach staging or production.",
    rule: "deny if provenance.slsa_level < 2 or provenance.builder not in trusted_builders",
    enforcement: enforce("enforce", "enforce", "off", "enforce"),
    evaluatedIn: ["verify"],
    ownerId: "u-009",
    exemptions: [
      {
        id: "exm-002",
        targetId: "pl-payments-svc-cd",
        reason:
          "Bitbucket attestor reports level 2 until the hosted builder migration finishes; level 3 requirement deferred.",
        grantedById: "u-004",
        expiresAt: daysFromNow(24),
      },
    ],
    updatedAt: daysAgo(27),
  },
  {
    id: "gate-change-ticket",
    name: "Approved change for production",
    category: "Change",
    description:
      "Production deployments of PCI-scoped services must reference a change request in an approved state. Standard changes are pre-approved.",
    rule: 'deny if environment.tier == "production" and service.pci and not change.approved',
    enforcement: enforce("enforce", "off", "off"),
    evaluatedIn: ["verify"],
    ownerId: "u-004",
    exemptions: [],
    updatedAt: daysAgo(51),
  },
  {
    id: "gate-freeze-window",
    name: "No deployments in a freeze window",
    category: "Change",
    description:
      "Deployments into a frozen environment are blocked unless the run carries an exception approved by the change manager.",
    rule: "deny if freeze.active(environment) and not freeze.exception(run)",
    enforcement: enforce("enforce", "off", "off"),
    evaluatedIn: ["verify"],
    ownerId: "u-004",
    exemptions: [],
    updatedAt: daysAgo(3),
  },
  {
    id: "gate-two-person",
    name: "Two-person rule",
    category: "Change",
    description:
      "Production approvals must come from someone other than the person who triggered the run or authored the commit.",
    rule: "deny if approver in {run.actor, commit.author}",
    enforcement: enforce("enforce", "off", "off"),
    evaluatedIn: ["approval"],
    ownerId: "u-004",
    exemptions: [],
    updatedAt: daysAgo(120),
  },
]

const passDetail: Record<string, string> = {
  "gate-vuln-critical": "0 critical findings",
  "gate-secrets-scan": "No leaks found in the pushed commits",
  "gate-signed-artifact": "Signature verified against the CI identity",
  "gate-coverage": "Coverage at or above the threshold",
  "gate-eval-threshold": "Composite above 85 with no regressions",
  "gate-license-allowlist": "All component licenses on the allowlist",
  "gate-provenance": "Provenance attestation verified",
  "gate-change-ticket": "Change approved or standard change",
  "gate-freeze-window": "Target environment not frozen",
  "gate-two-person": "Approved by someone other than the author",
}

/**
 * Result of one gate on one run, or `undefined` when the gate was not
 * evaluated (the job that evaluates it never finished).
 */
export function evaluateGate(
  gate: Pick<PolicyGate, "id" | "evaluatedIn">,
  run: PipelineRun
): GateEvaluation | undefined {
  const jobs = runJobs(run).filter(
    (j) =>
      (gate.evaluatedIn as JobKind[]).includes(j.kind) &&
      (j.status === "Succeeded" || j.status === "Failed")
  )
  if (!jobs.length) return undefined
  const last = jobs[jobs.length - 1]
  const at =
    run.startedAt && last.startOffsetSec !== undefined
      ? new Date(
          new Date(run.startedAt).getTime() +
            (last.startOffsetSec + last.elapsedSec) * 1000
        ).toISOString()
      : (run.finishedAt ?? run.queuedAt)
  if (run.failure?.gateId === gate.id)
    return { runId: run.id, result: "fail", at, detail: run.failure.message }
  // A job that failed for another reason never reached this gate's verdict.
  if (jobs.every((j) => j.status === "Failed")) return undefined
  if (gate.id === "gate-coverage") {
    const profile = getTestProfile(run.pipelineId)
    if (!profile || !run.tests) return undefined
    return run.tests.coveragePct < profile.coverageThreshold
      ? {
          runId: run.id,
          result: "warn",
          at,
          detail: `Coverage ${run.tests.coveragePct}% is below the ${profile.coverageThreshold}% threshold`,
        }
      : {
          runId: run.id,
          result: "pass",
          at,
          detail: `Coverage ${run.tests.coveragePct}% (threshold ${profile.coverageThreshold}%)`,
        }
  }
  if (gate.id === "gate-two-person") {
    const gateJob = jobs.find((j) => j.manual)
    if (!gateJob || gateJob.status !== "Succeeded") return undefined
    return {
      runId: run.id,
      result: "pass",
      at,
      detail: `${gateJob.approvals.length} of ${gateJob.requiredApprovals} approvals from independent approvers`,
    }
  }
  if (gate.id === "gate-change-ticket" && run.links.changeNumber)
    return {
      runId: run.id,
      result: "pass",
      at,
      detail: `Change ${run.links.changeNumber} is approved`,
    }
  if (gate.id === "gate-eval-threshold" && run.links.evalRunId)
    return {
      runId: run.id,
      result: "pass",
      at,
      detail: `Gate passed on ${run.links.evalRunId}`,
    }
  return {
    runId: run.id,
    result: "pass",
    at,
    detail: passDetail[gate.id] ?? "Passed",
  }
}

/** Evaluations of a gate across runs, newest first. */
export function gateEvaluations(
  gate: Pick<PolicyGate, "id" | "evaluatedIn">,
  runs: PipelineRun[] = pipelineRuns,
  limit?: number
): GateEvaluation[] {
  const out: GateEvaluation[] = []
  for (const r of runs) {
    const e = evaluateGate(gate, r)
    if (e) out.push(e)
  }
  out.sort((a, b) => b.at.localeCompare(a.at))
  return limit ? out.slice(0, limit) : out
}

/** Pass rate and blocked-run count of a gate over the last `days`. */
export function gateStats(
  gate: Pick<PolicyGate, "id" | "evaluatedIn">,
  runs: PipelineRun[] = pipelineRuns,
  days = 30
) {
  const since = new Date(NOW.getTime() - days * DAY).toISOString()
  const evaluations = gateEvaluations(gate, runs).filter((e) => e.at >= since)
  const blocked = evaluations.filter((e) => e.result === "fail").length
  const warned = evaluations.filter((e) => e.result === "warn").length
  const passed = evaluations.length - blocked - warned
  return {
    evaluations: evaluations.length,
    passed,
    warned,
    blocked,
    passRatePct: evaluations.length
      ? Math.round(
          ((evaluations.length - blocked) / evaluations.length) * 1000
        ) / 10
      : 100,
  }
}

/** Policy gates with their 30-day statistics from the seeded runs. */
export const policyGates: PolicyGate[] = gateSeeds.map((g) => {
  const stats = gateStats(g)
  return {
    ...g,
    passRate30d: stats.passRatePct,
    blockedRuns30d: stats.blocked,
    recentEvaluations: gateEvaluations(g, pipelineRuns, 12),
  }
})

export function getPolicyGate(id?: string) {
  return policyGates.find((g) => g.id === id)
}

export const gateCategories: PolicyGate["category"][] = [
  "Security",
  "Quality",
  "Compliance",
  "Change",
]

/* -------------------------------------------------------------------------- */
/* Secrets and variables                                                       */
/* -------------------------------------------------------------------------- */

type SecretSeed = Omit<CicdSecret, "usedByPipelineIds" | "masked"> & {
  /** Pipelines that read it without declaring it in `variables`. */
  alsoUsedBy?: string[]
}

const secretSeeds: SecretSeed[] = [
  {
    id: "sec-registry-token",
    name: "REGISTRY_TOKEN",
    kind: "secret",
    scope: "Organization",
    protected: false,
    lastRotated: daysAgo(21),
    expiresAt: daysFromNow(69),
    rotatedById: "u-010",
    description: "Push token for the container registries.",
  },
  {
    id: "sec-openrouter-ci",
    name: "OPENROUTER_API_KEY",
    kind: "secret",
    scope: "Organization",
    protected: false,
    lastRotated: daysAgo(58),
    expiresAt: daysFromNow(32),
    rotatedById: "u-001",
    description: "Model gateway key with a CI-only budget, used by eval jobs.",
  },
  {
    id: "sec-deploy-role",
    name: "DEPLOY_ROLE_ARN",
    kind: "secret",
    scope: "Organization",
    protected: true,
    lastRotated: daysAgo(9),
    rotatedById: "u-018",
    description:
      "Role the in-VPC deployers assume through OIDC. No static credential.",
  },
  {
    id: "sec-cosign-key",
    name: "COSIGN_PRIVATE_KEY",
    kind: "secret",
    scope: "Organization",
    protected: true,
    lastRotated: daysAgo(132),
    expiresAt: daysFromNow(48),
    rotatedById: "u-009",
    description:
      "Signing key for registries without keyless support (GitLab, Artifactory).",
    alsoUsedBy: ["pl-portal-web-ci", "pl-payments-svc-ci"],
  },
  {
    id: "sec-pypi-token",
    name: "PYPI_TOKEN",
    kind: "secret",
    scope: "Repository",
    scopeTargetId: "repo-agent-runtime",
    protected: true,
    lastRotated: daysAgo(74),
    expiresAt: daysFromNow(16),
    rotatedById: "u-010",
    description: "Publish token for the agentops-runtime wheel.",
  },
  {
    id: "sec-npm-token",
    name: "NPM_TOKEN",
    kind: "secret",
    scope: "Repository",
    scopeTargetId: "repo-agent-runtime",
    protected: true,
    lastRotated: daysAgo(85),
    expiresAt: daysFromNow(5),
    rotatedById: "u-010",
    description: "Publish token for @agentops/runtime-client.",
  },
  {
    id: "sec-artifactory-token",
    name: "ARTIFACTORY_TOKEN",
    kind: "secret",
    scope: "Repository",
    scopeTargetId: "repo-payments-svc",
    protected: true,
    lastRotated: daysAgo(41),
    expiresAt: daysFromNow(49),
    rotatedById: "u-011",
    description: "Push token for the PCI-scoped Artifactory repository.",
  },
  {
    id: "sec-tf-state-role",
    name: "TF_STATE_ROLE_ARN",
    kind: "secret",
    scope: "Repository",
    scopeTargetId: "repo-platform-infra",
    protected: true,
    lastRotated: daysAgo(160),
    rotatedById: "u-003",
    description: "Read-only role for the Terraform state bucket.",
  },
  {
    id: "sec-codecov-token",
    name: "CODECOV_TOKEN",
    kind: "secret",
    scope: "Organization",
    protected: false,
    lastRotated: daysAgo(367),
    expiresAt: daysAgo(2),
    rotatedById: "u-014",
    description: "Coverage upload token. Uploads fall back to tokenless mode.",
    alsoUsedBy: pipelines.filter((p) => p.kind === "CI").map((p) => p.id),
  },
  {
    id: "sec-slack-webhook",
    name: "SLACK_WEBHOOK_URL",
    kind: "secret",
    scope: "Organization",
    protected: false,
    lastRotated: daysAgo(203),
    rotatedById: "u-018",
    description: "Incoming webhook for pipeline summaries.",
    alsoUsedBy: pipelines
      .filter((p) =>
        p.stages.some((s) => s.jobs.some((j) => j.kind === "notify"))
      )
      .map((p) => p.id),
  },
  {
    id: "sec-prod-us-kubeconfig",
    name: "KUBE_CONTEXT",
    kind: "secret",
    scope: "Environment",
    scopeTargetId: "env-agents-prod-us",
    protected: true,
    lastRotated: daysAgo(14),
    expiresAt: daysFromNow(76),
    rotatedById: "u-018",
    description: "Short-lived cluster context for eks-prod-east.",
    alsoUsedBy: pipelines
      .filter((p) =>
        p.stages.some((s) =>
          s.jobs.some((j) => j.environmentId === "env-agents-prod-us")
        )
      )
      .map((p) => p.id),
  },
  {
    id: "sec-payments-db-url",
    name: "PAYMENTS_DB_MIGRATION_URL",
    kind: "secret",
    scope: "Environment",
    scopeTargetId: "env-svc-prod",
    protected: true,
    lastRotated: daysAgo(96),
    expiresAt: daysFromNow(9),
    rotatedById: "u-006",
    description: "Connection string used by the migration step in production.",
    alsoUsedBy: ["pl-payments-svc-cd"],
  },
  {
    id: "sec-var-eval-threshold",
    name: "EVAL_THRESHOLD",
    kind: "variable",
    scope: "Organization",
    value: "85",
    protected: false,
    lastRotated: daysAgo(18),
    rotatedById: "u-018",
    description: "Composite score an agent build must reach.",
    alsoUsedBy: pipelines
      .filter((p) => p.variables.some((v) => v.key === "EVAL_THRESHOLD"))
      .map((p) => p.id),
  },
  {
    id: "sec-var-registry",
    name: "REGISTRY",
    kind: "variable",
    scope: "Organization",
    value: "ghcr.io/agentops",
    protected: false,
    lastRotated: daysAgo(240),
    rotatedById: "u-010",
    description: "Default container registry.",
    alsoUsedBy: pipelines
      .filter((p) =>
        p.variables.some(
          (v) => v.key === "REGISTRY" && v.value === "ghcr.io/agentops"
        )
      )
      .map((p) => p.id),
  },
  {
    id: "sec-var-canary-steps",
    name: "CANARY_STEPS",
    kind: "variable",
    scope: "Environment",
    scopeTargetId: "env-agents-prod-us",
    value: "5,25,100",
    protected: true,
    lastRotated: daysAgo(77),
    rotatedById: "u-018",
    description: "Traffic steps for canary rollouts.",
    alsoUsedBy: pipelines
      .filter((p) => p.variables.some((v) => v.key === "CANARY_STEPS"))
      .map((p) => p.id),
  },
  {
    id: "sec-var-playwright-workers",
    name: "PLAYWRIGHT_WORKERS",
    kind: "variable",
    scope: "Repository",
    scopeTargetId: "repo-portal-web",
    value: "4",
    protected: false,
    lastRotated: daysAgo(29),
    rotatedById: "u-017",
    description: "Parallel workers for the end-to-end suite.",
    alsoUsedBy: ["pl-portal-web-ci"],
  },
]

/** Pipelines that read a secret, from their variable declarations. */
function usedBy(seed: SecretSeed, list: Pipeline[] = pipelines) {
  const declared = list
    .filter((p) => p.variables.some((v) => v.secretId === seed.id))
    .map((p) => p.id)
  return [...new Set([...declared, ...(seed.alsoUsedBy ?? [])])]
}

/** Secrets and plain variables available to pipelines. */
export const cicdSecrets: CicdSecret[] = secretSeeds.map((seed) => {
  const secret: CicdSecret = {
    id: seed.id,
    name: seed.name,
    kind: seed.kind,
    scope: seed.scope,
    scopeTargetId: seed.scopeTargetId,
    value: seed.value,
    masked: seed.kind === "secret",
    protected: seed.protected,
    lastRotated: seed.lastRotated,
    expiresAt: seed.expiresAt,
    rotatedById: seed.rotatedById,
    usedByPipelineIds: usedBy(seed),
    description: seed.description,
  }
  return secret
})

export function getCicdSecret(id?: string) {
  return cicdSecrets.find((s) => s.id === id)
}

/** Days a secret may go without rotation before it is flagged. */
export const SECRET_MAX_AGE_DAYS = 180
/** Days before expiry that a secret is flagged as expiring. */
export const SECRET_EXPIRY_WARNING_DAYS = 14

export type SecretHealth = "Valid" | "Expiring" | "Expired" | "Stale"

/** Rotation health of a secret at `at`. Variables are always Valid. */
export function secretHealth(
  secret: Pick<CicdSecret, "kind" | "expiresAt" | "lastRotated">,
  at: Date = clock()
): SecretHealth {
  if (secret.kind === "variable") return "Valid"
  const now = at.getTime()
  if (secret.expiresAt) {
    const left = new Date(secret.expiresAt).getTime() - now
    if (left <= 0) return "Expired"
    if (left <= SECRET_EXPIRY_WARNING_DAYS * DAY) return "Expiring"
  }
  if (now - new Date(secret.lastRotated).getTime() > SECRET_MAX_AGE_DAYS * DAY)
    return "Stale"
  return "Valid"
}

/** Secrets that are expired, expiring or overdue for rotation. */
export function secretsNeedingAttention(
  list: CicdSecret[] = cicdSecrets,
  at: Date = clock()
) {
  return list.filter((s) => secretHealth(s, at) !== "Valid")
}

/* -------------------------------------------------------------------------- */
/* Freeze windows                                                              */
/* -------------------------------------------------------------------------- */

const productionEnvIds = cicdEnvironments
  .filter((e) => e.tier === "production")
  .map((e) => e.id)

/** Deployment freeze windows, soonest first after the active one. */
export const cicdFreezeWindows: CicdFreezeWindow[] = [
  {
    id: "frz-quarter-close",
    name: "Quarter-close payments freeze",
    start: ACTIVE_FREEZE_START,
    end: daysFromNow(1.9),
    envIds: ["env-svc-prod"],
    reason:
      "Finance closes the fiscal quarter. No changes to customer-facing services while settlement and reconciliation run.",
    createdById: "u-004",
    exceptions: [
      {
        id: "fex-001",
        changeNumber: "CHG0031118",
        pipelineId: "pl-payments-svc-cd",
        reason:
          "Emergency hotfix for the retry-handler memory leak; ECAB approved the exception.",
        approvedById: "u-004",
      },
    ],
  },
  {
    id: "frz-peak-week",
    name: "Peak trading week",
    start: daysFromNow(20.4),
    end: daysFromNow(26.4),
    envIds: productionEnvIds,
    reason:
      "Highest traffic week of the year. Production is frozen across both lanes; fixes need an emergency change.",
    createdById: "u-004",
    exceptions: [],
  },
  {
    id: "frz-year-end",
    name: "Year-end change freeze",
    start: daysFromNow(43.4),
    end: daysFromNow(60.4),
    envIds: productionEnvIds,
    reason: "Reduced on-call cover over the holidays.",
    createdById: "u-004",
    exceptions: [],
  },
  {
    id: "frz-provider-migration",
    name: "Model provider migration",
    start: daysAgo(24.2),
    end: daysAgo(22.2),
    envIds: ["env-agents-prod-us", "env-agents-prod-eu"],
    reason:
      "Routing moved to the new provider gateway. Agent releases were held so regressions could be attributed.",
    createdById: "u-001",
    exceptions: [],
  },
]

export function getCicdFreezeWindow(id?: string) {
  return cicdFreezeWindows.find((f) => f.id === id)
}

export type FreezeStatus = "Active" | "Upcoming" | "Ended"

export function freezeStatus(
  window: Pick<CicdFreezeWindow, "start" | "end">,
  at: Date = clock()
): FreezeStatus {
  const iso = at.toISOString()
  if (iso < window.start) return "Upcoming"
  if (iso >= window.end) return "Ended"
  return "Active"
}

/** Freeze window covering an environment at `at`, if any. */
export function activeFreezeFor(
  envId: string,
  list: CicdFreezeWindow[] = cicdFreezeWindows,
  at: Date = clock()
) {
  return list.find(
    (w) => w.envIds.includes(envId) && freezeStatus(w, at) === "Active"
  )
}

/** True when a run or change is exempt from a freeze window. */
export function hasFreezeException(
  window: Pick<CicdFreezeWindow, "exceptions">,
  ref: { changeNumber?: string; pipelineId?: string }
) {
  return window.exceptions.some(
    (x) =>
      (x.changeNumber !== undefined && x.changeNumber === ref.changeNumber) ||
      (x.changeNumber === undefined &&
        x.pipelineId !== undefined &&
        x.pipelineId === ref.pipelineId)
  )
}

/* -------------------------------------------------------------------------- */
/* Compliance posture                                                          */
/* -------------------------------------------------------------------------- */

export interface PostureCheck {
  id: string
  label: string
  category: PolicyGate["category"]
  passed: number
  total: number
  weight: number
  detail: string
}

export interface CompliancePosture {
  /** Weighted share of checks that pass, 0 to 100. */
  score: number
  checks: PostureCheck[]
}

/**
 * Delivery compliance posture from the current state of repositories, gates,
 * secrets, artifacts, environments and deployments. Pass the client stores'
 * lists to rescore after a mutation.
 */
export function compliancePosture(
  input: {
    repositories?: Repository[]
    gates?: PolicyGate[]
    secrets?: CicdSecret[]
    artifacts?: Artifact[]
    environments?: CicdEnvironment[]
    deployments?: CicdDeployment[]
  } = {},
  at: Date = clock()
): CompliancePosture {
  const repos = input.repositories ?? repositories
  const gates = input.gates ?? policyGates
  const secrets = input.secrets ?? cicdSecrets
  const arts = input.artifacts ?? artifacts
  const envs = input.environments ?? cicdEnvironments
  const deps = input.deployments ?? cicdDeployments

  const since = new Date(at.getTime() - 30 * DAY).toISOString()
  const images = arts.filter(
    (a) => a.type === "Container image" && a.createdAt >= since
  )
  const prod = envs.filter((e) => e.tier === "production")
  const live = new Set(
    envs.flatMap((e) =>
      currentDeploymentsByRepo(e.id, deps).map((d) => d.artifactId)
    )
  )
  const liveArtifacts = arts.filter((a) => live.has(a.id))
  const realSecrets = secrets.filter((s) => s.kind === "secret")

  const checks: PostureCheck[] = [
    {
      id: "branch-protection",
      label: "Default branches need review and passing checks",
      category: "Quality",
      passed: repos.filter(
        (r) =>
          r.branchProtection.requiredReviews >= 1 &&
          r.branchProtection.requiredChecks.length > 0 &&
          !r.branchProtection.allowForcePush
      ).length,
      total: repos.length,
      weight: 3,
      detail: "At least one review, required status checks, no force pushes.",
    },
    {
      id: "signed-commits",
      label: "Signed commits required",
      category: "Security",
      passed: repos.filter((r) => r.branchProtection.signedCommits).length,
      total: repos.length,
      weight: 1,
      detail:
        "Repositories that reject unsigned commits on the default branch.",
    },
    {
      id: "admin-enforcement",
      label: "Protection applies to administrators",
      category: "Compliance",
      passed: repos.filter((r) => r.branchProtection.enforceAdmins).length,
      total: repos.length,
      weight: 1,
      detail: "Administrators cannot bypass branch protection.",
    },
    {
      id: "signed-artifacts",
      label: "Images signed in the last 30 days",
      category: "Security",
      passed: images.filter((a) => a.signed).length,
      total: images.length,
      weight: 3,
      detail: "Container images carrying a verifiable signature.",
    },
    {
      id: "provenance",
      label: "Images with SLSA 2+ provenance",
      category: "Compliance",
      passed: images.filter((a) => a.slsaLevel >= 2).length,
      total: images.length,
      weight: 2,
      detail: "Build provenance attested by a trusted builder.",
    },
    {
      id: "no-live-criticals",
      label: "No open criticals in deployed artifacts",
      category: "Security",
      passed: liveArtifacts.filter(
        (a) =>
          !a.vulnerabilities.some(
            (v) => v.severity === "Critical" && v.status === "Open"
          )
      ).length,
      total: liveArtifacts.length,
      weight: 3,
      detail: "Artifacts currently running in any environment.",
    },
    {
      id: "secret-rotation",
      label: "Secrets in date",
      category: "Security",
      passed: realSecrets.filter((s) => secretHealth(s, at) === "Valid").length,
      total: realSecrets.length,
      weight: 2,
      detail: `Not expired, not expiring within ${SECRET_EXPIRY_WARNING_DAYS} days, rotated within ${SECRET_MAX_AGE_DAYS} days.`,
    },
    {
      id: "production-protection",
      label: "Production environments gated",
      category: "Change",
      passed: prod.filter(
        (e) =>
          e.protection.requiredApprovals >= 1 &&
          e.protection.preventSelfApproval
      ).length,
      total: prod.length,
      weight: 3,
      detail: "At least one approval and no self-approval.",
    },
    {
      id: "gates-enforced",
      label: "Gates enforced in production",
      category: "Change",
      passed: gates.filter((g) => g.enforcement.production === "enforce")
        .length,
      total: gates.length,
      weight: 2,
      detail: "Gates that block rather than warn on the production tier.",
    },
  ]
  const weight = checks.reduce((s, c) => s + (c.total ? c.weight : 0), 0)
  const earned = checks.reduce(
    (s, c) => s + (c.total ? (c.passed / c.total) * c.weight : 0),
    0
  )
  return {
    score: weight ? Math.round((earned / weight) * 100) : 100,
    checks,
  }
}
