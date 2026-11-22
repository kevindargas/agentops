/**
 * CI/CD domain model. Types and status vocabularies only; the fixtures live in
 * the sibling `cicd-*.ts` modules and `cicd.ts` re-exports everything, so
 * client components import from `@/lib/data/cicd`.
 *
 * Id prefixes: repositories `repo-`, pipelines `pl-`, runs `run-`,
 * environments `env-`, deployments `dep-`, artifacts `art-`, runner pools
 * `pool-`, runners `rnr-`, flaky tests `tst-`, policy gates `gate-`, secrets
 * and variables `sec-`, freeze windows `frz-`.
 */

import type { DeploymentEnvironment } from "@/lib/types"

/* -------------------------------------------------------------------------- */
/* Repositories                                                                */
/* -------------------------------------------------------------------------- */

export type RepoProvider = "GitHub" | "GitLab" | "Bitbucket"
export type RepoLanguage = "Python" | "TypeScript" | "Go" | "Kotlin" | "HCL"

export interface BranchProtection {
  /** Protected branch pattern, normally the default branch. */
  branch: string
  /** Job names that must pass before merge. */
  requiredChecks: string[]
  requiredReviews: number
  requireCodeOwners: boolean
  signedCommits: boolean
  linearHistory: boolean
  enforceAdmins: boolean
  allowForcePush: boolean
  dismissStaleReviews: boolean
}

export interface Repository {
  id: string
  /** Short name, e.g. `support-triage`. */
  name: string
  /** `org/name` slug shown in mono. */
  fullName: string
  provider: RepoProvider
  url: string
  defaultBranch: string
  language: RepoLanguage
  description: string
  visibility: "Private" | "Internal"
  /** Deployed agent built from this repo (`agt-`). */
  agentId?: string
  /** CMDB service or system built or managed from this repo (`ci-`). */
  serviceId?: string
  /** Owning group (`g-`). */
  groupId: string
  ownerId: string
  topics: string[]
  openPullRequests: number
  branchProtection: BranchProtection
}

/* -------------------------------------------------------------------------- */
/* Pipelines                                                                   */
/* -------------------------------------------------------------------------- */

export type PipelineKind = "CI" | "CD" | "Release" | "Scheduled" | "Eval"

export type PipelineTrigger =
  | { kind: "push"; branches: string[]; paths?: string[] }
  | { kind: "pull_request"; branches: string[] }
  | { kind: "tag"; pattern: string }
  | { kind: "schedule"; cron: string; timezone: string }
  | { kind: "manual" }
  | { kind: "upstream"; pipelineId: string }

export type RunTriggerKind = PipelineTrigger["kind"]

/**
 * What a job does. Drives its step template, its log content and where a
 * failure category can land.
 */
export type JobKind =
  | "lint"
  | "test"
  | "integration"
  | "build"
  | "publish"
  | "scan"
  | "eval"
  | "verify"
  | "approval"
  | "deploy"
  | "smoke"
  | "plan"
  | "package"
  | "notify"

export interface PipelineStepDef {
  id: string
  name: string
  /** Shell command; mutually exclusive with `uses`. */
  run?: string
  /** Reusable action reference, e.g. `actions/checkout@v5`. */
  uses?: string
  /** Relative share of the job's duration. */
  weight: number
}

export interface PipelineJobDef {
  id: string
  name: string
  kind: JobKind
  /** Ids of jobs that must finish first. */
  needs: string[]
  /** Runner label; resolves to a pool through `poolForLabel`. */
  runsOn: string
  timeoutMin: number
  /** Manual approval gate: the run stops here as "Waiting approval". */
  manual?: boolean
  /** A failure does not fail the run. */
  allowFailure?: boolean
  /** One job instance per value; a single dimension keeps the graph readable. */
  matrix?: { key: string; values: string[] }
  /** Target environment (`env-`) for deploy, smoke and approval jobs. */
  environmentId?: string
  /** Skipped on runs that are not on the default branch or a tag. */
  defaultBranchOnly?: boolean
  /** Typical duration in seconds; runs jitter around it. */
  typicalSec: number
  steps: PipelineStepDef[]
}

export interface PipelineStageDef {
  id: string
  name: string
  jobs: PipelineJobDef[]
}

export interface PipelineVariable {
  key: string
  value: string
  /** Value comes from a secret (`sec-`) and is masked in logs. */
  secretId?: string
}

export interface PipelineConcurrency {
  group: string
  /** `cancel` supersedes in-flight runs, `queue` waits, `allow` runs in parallel. */
  policy: "cancel" | "queue" | "allow"
  limit: number
}

export interface PipelineCache {
  key: string
  paths: string[]
  restoreKeys: string[]
}

export interface Pipeline {
  id: string
  name: string
  kind: PipelineKind
  repoId: string
  /** Path of the config file in the repo. */
  file: string
  description: string
  ownerId: string
  enabled: boolean
  /** Set when `enabled` is false. */
  pausedReason?: string
  triggers: PipelineTrigger[]
  stages: PipelineStageDef[]
  variables: PipelineVariable[]
  concurrency: PipelineConcurrency
  cache?: PipelineCache
  retention: { logsDays: number; artifactsDays: number }
  createdAt: string
  updatedAt: string
}

/* -------------------------------------------------------------------------- */
/* Runs                                                                        */
/* -------------------------------------------------------------------------- */

export type PipelineRunStatus =
  | "Queued"
  | "Running"
  | "Succeeded"
  | "Failed"
  | "Canceled"
  | "Waiting approval"
  | "Skipped"

/** Job, stage and step states. `Pending` means blocked on `needs`. */
export type JobStatus =
  | "Pending"
  | "Queued"
  | "Running"
  | "Succeeded"
  | "Failed"
  | "Canceled"
  | "Skipped"
  | "Waiting approval"

export type FailureCategory =
  | "Test failure"
  | "Build error"
  | "Infrastructure"
  | "Timeout"
  | "Flaky test"
  | "Policy gate"
  | "Eval gate"

export interface RunFailure {
  category: FailureCategory
  /** Run job id (matrix jobs carry their suffix). */
  jobId: string
  stepId: string
  message: string
  /** Policy gate (`gate-`) that blocked the run, for Policy and Eval gates. */
  gateId?: string
  /** Name of the failing test, for Test failure and Flaky test. */
  testName?: string
  exitCode: number
}

export interface RunStep {
  id: string
  name: string
  status: JobStatus
  /** Seconds after the job started. */
  startOffsetSec: number
  durationSec: number
}

export interface GateApproval {
  userId: string
  status: "Approved" | "Rejected"
  at: string
  comment?: string
}

/**
 * How a job will end. Fixed when the run is created so the simulation is
 * deterministic; the UI should read `status`, not this.
 */
export interface JobPlan {
  outcome: "Succeeded" | "Failed"
  /** Seconds the job waits for a runner once its needs are met. */
  queueSec: number
  failStepId?: string
  failure?: Omit<RunFailure, "jobId">
  /** Seeded gates resolve on their own after `durationSec`; live ones wait. */
  autoDecision?: {
    status: "Approved" | "Rejected"
    by: { userId: string; comment?: string }[]
  }
}

export interface RunJob {
  /** Unique within the run; matrix instances are `<defId>-<value>`. */
  id: string
  /** Id of the job in the pipeline definition. */
  defId: string
  name: string
  kind: JobKind
  stageId: string
  status: JobStatus
  needs: string[]
  runnerLabel: string
  /** Assigned once the job leaves the queue. */
  runnerId?: string
  /** Seconds after the run started that the job began running. */
  startOffsetSec?: number
  /** Actual duration when finished; expected duration while pending or running. */
  durationSec: number
  /** Seconds of work done so far; equals `durationSec` when finished. */
  elapsedSec: number
  /** Seconds spent waiting for a runner. */
  queuedSec: number
  manual: boolean
  allowFailure: boolean
  timeoutMin: number
  environmentId?: string
  matrixValue?: string
  steps: RunStep[]
  /** Decisions on a manual gate. */
  approvals: GateApproval[]
  /** Approvals a gate needs before it opens. */
  requiredApprovals: number
  /** Set on jobs a failed-only rerun kept from the previous attempt. */
  reusedFromRunId?: string
  plan: JobPlan
}

export interface RunStage {
  id: string
  name: string
  status: JobStatus
  jobs: RunJob[]
}

export interface RunCommit {
  sha: string
  message: string
  authorId: string
}

export interface RunTrigger {
  kind: RunTriggerKind
  /** Person who pushed, opened the PR or pressed the button; absent for schedules. */
  actorId?: string
  /** Run of the upstream pipeline that triggered this one. */
  upstreamRunId?: string
  tag?: string
}

export interface FailedTest {
  name: string
  suite: string
  file: string
  error: string
  /** Flaky test record (`tst-`) when the test is a known flake. */
  flakyTestId?: string
}

export interface RunTestSummary {
  passed: number
  failed: number
  skipped: number
  flaky: number
  coveragePct: number
  durationSec: number
  failedTests: FailedTest[]
}

export interface RunLinks {
  /** Agent release (`rel-`) this run ships. */
  releaseId?: string
  /** Eval run (`ev-`) the eval gate was evaluated on. */
  evalRunId?: string
  /** Change request (`CHG`) authorising a production deployment. */
  changeNumber?: string
}

export interface PipelineRun {
  id: string
  pipelineId: string
  repoId: string
  /** Sequence number within the pipeline, shown as `#128`. */
  number: number
  attempt: number
  /** Run this one retries. */
  retryOf?: string
  status: PipelineRunStatus
  trigger: RunTrigger
  branch: string
  commit: RunCommit
  pullRequest?: { number: number; title: string }
  /** Version being built or shipped, when the run has one. */
  version?: string
  variables: Record<string, string>
  queuedAt: string
  startedAt?: string
  finishedAt?: string
  /** Seconds between queueing and the first job starting. */
  queueSec: number
  /** Wall-clock seconds since `startedAt` (to `finishedAt` when finished). */
  durationSec: number
  stages: RunStage[]
  failure?: RunFailure
  tests?: RunTestSummary
  /** Artifacts this run published. */
  artifactIds: string[]
  /** Artifact a deploy run ships (built by an earlier run). */
  sourceArtifactId?: string
  /** Deployments created by this run, in order. */
  deploymentIds: string[]
  /** The deployment that matters most: the furthest environment reached. */
  deploymentId?: string
  links: RunLinks
  /** Sum of job durations in minutes, the billable figure. */
  buildMinutes: number
  /** Runner cost in USD. */
  cost: number
  /** Planned queue time in seconds; `queueSec` counts up to it. */
  plannedQueueSec: number
}

export type LogLevel = "info" | "warn" | "error" | "debug" | "cmd"

export interface LogLine {
  /** 1-based line number within the job log. */
  n: number
  /** Milliseconds after the job started. */
  offsetMs: number
  level: LogLevel
  text: string
}

export interface JobLogStep {
  stepId: string
  name: string
  status: JobStatus
  startOffsetMs: number
  durationMs: number
  lines: LogLine[]
}

/* -------------------------------------------------------------------------- */
/* Environments and deployments                                                */
/* -------------------------------------------------------------------------- */

export type EnvironmentTier = DeploymentEnvironment
export type EnvironmentHealth = "Healthy" | "Degraded" | "Outage"
export type EnvironmentLane = "Agents" | "Services"

export interface EnvironmentProtection {
  requiredApprovals: number
  approverGroupIds: string[]
  waitTimerMin: number
  /** Branch patterns allowed to deploy; empty means any. */
  allowedBranches: string[]
  preventSelfApproval: boolean
}

export interface EnvironmentLock {
  lockedById: string
  reason: string
  since: string
}

export interface CicdEnvironment {
  id: string
  name: string
  tier: EnvironmentTier
  lane: EnvironmentLane
  region: string
  /** Cluster the environment runs on; `clusterId` is its CMDB id when known. */
  cluster: string
  clusterId?: string
  url: string
  description: string
  health: EnvironmentHealth
  /** Latest Succeeded deployment into this environment. */
  currentDeploymentId?: string
  protection: EnvironmentProtection
  lock?: EnvironmentLock
  /** Environments a deployment here can be promoted to, in lane order. */
  promotesTo: string[]
  /** Position in the promotion lane, 0 first. */
  order: number
  ownerGroupId: string
}

export type CicdDeploymentStatus =
  | "In progress"
  | "Succeeded"
  | "Failed"
  | "Rolled back"
  | "Waiting approval"
  | "Canceled"

export type DeployStrategy = "Rolling" | "Blue-green" | "Canary" | "Recreate"

export interface DeploymentApproval {
  userId: string
  status: "Approved" | "Rejected" | "Pending"
  at?: string
  comment?: string
}

export interface CicdDeployment {
  id: string
  envId: string
  repoId: string
  /** Absent for rollbacks and promotions started from the Environments page. */
  runId?: string
  /** Deploy job in `runId` that performs it, and the gate in front of it. */
  jobId?: string
  gateJobId?: string
  pipelineId?: string
  artifactId: string
  version: string
  sha: string
  status: CicdDeploymentStatus
  strategy: DeployStrategy
  deployedById: string
  approvals: DeploymentApproval[]
  requiredApprovals: number
  /** When the deployment was requested (or started, without a gate). */
  startedAt: string
  finishedAt?: string
  durationSec: number
  /** 0 to 100 while In progress. */
  progressPct: number
  /** Commits shipped since the previous deployment of the repo to this environment. */
  commitsIncluded: number
  /** Deployment this one undoes. */
  rollbackOf?: string
  changeNumber?: string
  releaseId?: string
  note?: string
}

/* -------------------------------------------------------------------------- */
/* Artifacts                                                                   */
/* -------------------------------------------------------------------------- */

export type ArtifactType =
  | "Container image"
  | "npm package"
  | "Python wheel"
  | "Helm chart"
  | "Model bundle"

export type VulnerabilitySeverity = "Critical" | "High" | "Medium" | "Low"
export type VulnerabilityStatus = "Open" | "Accepted risk" | "Fixed"

export interface Vulnerability {
  /** `CVE-2026-12345`. */
  id: string
  package: string
  installedVersion: string
  fixedVersion?: string
  severity: VulnerabilitySeverity
  status: VulnerabilityStatus
  title: string
}

export interface SbomComponent {
  name: string
  version: string
  license: string
  type: "library" | "os" | "framework"
}

export interface ArtifactSbom {
  format: "SPDX 2.3" | "CycloneDX 1.6"
  components: number
  licenses: { license: string; count: number }[]
  sample: SbomComponent[]
}

export interface Artifact {
  id: string
  type: ArtifactType
  /** Registry path or package name. */
  name: string
  version: string
  tags: string[]
  digest: string
  sizeBytes: number
  repoId: string
  pipelineId: string
  runId: string
  sha: string
  createdAt: string
  signed: boolean
  signer?: string
  /** SLSA build level, 0 to 3. */
  slsaLevel: 0 | 1 | 2 | 3
  builder: string
  sbom: ArtifactSbom
  vulnerabilities: Vulnerability[]
  /** Environments whose current deployment of the repo is this artifact. */
  deployedEnvIds: string[]
  pulls30d: number
  expiresAt?: string
  quarantined: boolean
  quarantineReason?: string
}

/* -------------------------------------------------------------------------- */
/* Runners                                                                     */
/* -------------------------------------------------------------------------- */

export type RunnerPoolKind = "Hosted" | "Self-hosted" | "Kubernetes autoscaled"
export type RunnerStatus =
  "Idle" | "Busy" | "Offline" | "Draining" | "Provisioning"

export interface RunnerPool {
  id: string
  name: string
  kind: RunnerPoolKind
  description: string
  labels: string[]
  os: string
  arch: "x64" | "arm64"
  vcpu: number
  ramGb: number
  gpu?: string
  autoscale?: {
    min: number
    max: number
    scaleUpQueueDepth: number
    idleTimeoutMin: number
  }
  /** USD per runner minute. */
  costPerMinute: number
  ownerGroupId: string
  /** Hourly series for the last 24 hours, oldest first. */
  series24h: RunnerPoolPoint[]
}

export interface RunnerPoolPoint {
  at: string
  /** Label for a chart axis, e.g. `14:00`. */
  label: string
  utilizationPct: number
  queueDepth: number
  waitSec: number
  online: number
}

export interface Runner {
  id: string
  poolId: string
  name: string
  status: RunnerStatus
  /** Set while Busy; points at a Running job of a Running run. */
  currentRunId?: string
  currentJobId?: string
  version: string
  ip: string
  lastSeen: string
  startedAt: string
  jobs24h: number
  /** Share of the last 24 hours spent on jobs, 0 to 100. */
  utilization24hPct: number
  /** Why the runner is Offline or Draining. */
  note?: string
}

export interface RunnerHeatCell {
  /** 0 is Monday. */
  day: number
  hour: number
  utilizationPct: number
}

/* -------------------------------------------------------------------------- */
/* Test insights                                                               */
/* -------------------------------------------------------------------------- */

export type TestOutcome = "pass" | "fail" | "flaky" | "skip"

export interface TestSuite {
  id: string
  repoId: string
  pipelineId: string
  name: string
  framework: string
  tests: number
  /** 30 daily points, oldest first. */
  durationTrendSec: number[]
  passRateTrend: number[]
  passRate30d: number
  avgDurationSec: number
}

export interface FlakyTest {
  id: string
  name: string
  suite: string
  file: string
  repoId: string
  pipelineId: string
  flakeRatePct: number
  /** Last 30 executions, oldest first. */
  outcomes: TestOutcome[]
  firstSeen: string
  lastFailed: string
  quarantined: boolean
  ownerId: string
  avgDurationMs: number
  failureMessage: string
  /** Runs where it failed or needed a retry. */
  affectedRunIds: string[]
}

export interface SlowTest {
  id: string
  name: string
  suite: string
  file: string
  repoId: string
  avgDurationMs: number
  p95DurationMs: number
  runs30d: number
  /** Change in average duration over 30 days, percent. */
  trendPct: number
}

export interface CoverageTrend {
  repoId: string
  thresholdPct: number
  currentPct: number
  /** Change over the window in percentage points. */
  deltaPct: number
  points: { date: string; label: string; pct: number }[]
}

/* -------------------------------------------------------------------------- */
/* Delivery controls                                                           */
/* -------------------------------------------------------------------------- */

export type GateCategory = "Security" | "Quality" | "Compliance" | "Change"
export type GateEnforcement = "enforce" | "warn" | "off"
export type GateResult = "pass" | "warn" | "fail"

export interface GateEvaluation {
  runId: string
  result: GateResult
  at: string
  detail: string
}

export interface GateExemption {
  id: string
  /** Repository (`repo-`) or pipeline (`pl-`) exempted. */
  targetId: string
  reason: string
  grantedById: string
  expiresAt: string
}

export interface PolicyGate {
  id: string
  name: string
  category: GateCategory
  description: string
  /** Rule in the policy language, shown in mono. */
  rule: string
  enforcement: Record<EnvironmentTier, GateEnforcement>
  /** Job kinds where the gate is evaluated. */
  evaluatedIn: JobKind[]
  ownerId: string
  passRate30d: number
  blockedRuns30d: number
  recentEvaluations: GateEvaluation[]
  exemptions: GateExemption[]
  updatedAt: string
}

export type SecretScope = "Organization" | "Repository" | "Environment"

export interface CicdSecret {
  id: string
  /** `REGISTRY_TOKEN`. */
  name: string
  kind: "secret" | "variable"
  scope: SecretScope
  /** Repository or environment id; absent for Organization scope. */
  scopeTargetId?: string
  /** Plain value for variables; secrets never carry one. */
  value?: string
  masked: boolean
  /** Only exposed to protected branches and environments. */
  protected: boolean
  lastRotated: string
  expiresAt?: string
  rotatedById: string
  usedByPipelineIds: string[]
  description: string
}

export interface FreezeException {
  id: string
  changeNumber?: string
  pipelineId?: string
  reason: string
  approvedById: string
}

export interface CicdFreezeWindow {
  id: string
  name: string
  start: string
  end: string
  envIds: string[]
  reason: string
  createdById: string
  exceptions: FreezeException[]
}

/* -------------------------------------------------------------------------- */
/* Delivery metrics                                                            */
/* -------------------------------------------------------------------------- */

export type DoraTier = "Elite" | "High" | "Medium" | "Low"

export interface DoraDay {
  /** `2026-11-05`. */
  date: string
  /** `Nov 5`. */
  label: string
  /** Production deployments that day. */
  deployments: number
  /** Median commit-to-production time of that day's deployments; null without one. */
  leadTimeHours: number | null
  /** Failed or rolled-back production deployments that day. */
  failures: number
  /** Mean time to restore for incidents that began that day; null without one. */
  restoreMinutes: number | null
  /** True when the point comes from run and deployment records, false for backfilled history. */
  derived: boolean
}
