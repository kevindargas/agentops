/**
 * CI/CD seeds that nothing else is derived into: repositories, pipeline
 * definitions (stages, jobs, steps), the runner pools and the YAML generator.
 * Runs, artifacts and deployments are simulated from these definitions in
 * `cicd-runs.ts`, so the config view, the graph and the run history can never
 * disagree.
 */

import type {
  BranchProtection,
  JobKind,
  Pipeline,
  PipelineJobDef,
  PipelineStageDef,
  PipelineStepDef,
  PipelineTrigger,
  RepoLanguage,
  Repository,
  RunnerPool,
} from "./cicd-types"
import { daysAgo } from "./seed"

/* -------------------------------------------------------------------------- */
/* Small deterministic helpers                                                 */
/* -------------------------------------------------------------------------- */

/** FNV-1a over a string; seeds per-record generators (`createRng(cicdHash(id))`). */
export function cicdHash(input: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

/** Deterministic lowercase hex of `length` characters for a key (shas, digests). */
export function hexFor(key: string, length: number) {
  let out = ""
  let i = 0
  while (out.length < length) {
    out += cicdHash(`${key}:${i++}`).toString(16).padStart(8, "0")
  }
  return out.slice(0, length)
}

/* -------------------------------------------------------------------------- */
/* Repositories                                                                */
/* -------------------------------------------------------------------------- */

export const CICD_ORG = "agentops"

function protection(
  checks: string[],
  overrides: Partial<BranchProtection> = {}
): BranchProtection {
  return {
    branch: "main",
    requiredChecks: checks,
    requiredReviews: 1,
    requireCodeOwners: true,
    signedCommits: false,
    linearHistory: true,
    enforceAdmins: false,
    allowForcePush: false,
    dismissStaleReviews: true,
    ...overrides,
  }
}

const agentChecks = [
  "Lint & typecheck",
  "Unit tests",
  "Build image",
  "Security scan",
  "Eval smoke suite",
]

export const repositories: Repository[] = [
  {
    id: "repo-support-triage",
    name: "support-triage",
    fullName: `${CICD_ORG}/support-triage`,
    provider: "GitHub",
    url: `https://github.com/${CICD_ORG}/support-triage`,
    defaultBranch: "main",
    language: "Python",
    description:
      "LangGraph agent that classifies, routes and drafts replies for inbound support tickets.",
    visibility: "Private",
    agentId: "agt-support-triage",
    groupId: "g-sd",
    ownerId: "u-002",
    topics: ["agent", "langgraph", "support"],
    openPullRequests: 4,
    branchProtection: protection(agentChecks, {
      requiredReviews: 2,
      signedCommits: true,
      enforceAdmins: true,
    }),
  },
  {
    id: "repo-it-helpdesk",
    name: "it-helpdesk-copilot",
    fullName: `${CICD_ORG}/it-helpdesk-copilot`,
    provider: "GitHub",
    url: `https://github.com/${CICD_ORG}/it-helpdesk-copilot`,
    defaultBranch: "main",
    language: "Python",
    description:
      "Employee-facing helpdesk copilot: password resets, access requests and how-to answers.",
    visibility: "Private",
    agentId: "agt-it-helpdesk",
    groupId: "g-sd",
    ownerId: "u-020",
    topics: ["agent", "langgraph", "itsm"],
    openPullRequests: 6,
    branchProtection: protection(agentChecks, { requiredReviews: 1 }),
  },
  {
    id: "repo-ops-analyst",
    name: "ops-analyst",
    fullName: `${CICD_ORG}/ops-analyst`,
    provider: "GitHub",
    url: `https://github.com/${CICD_ORG}/ops-analyst`,
    defaultBranch: "main",
    language: "Python",
    description:
      "LangChain agent answering operational questions over the semantic layer.",
    visibility: "Private",
    agentId: "agt-ops-analyst",
    groupId: "g-sre",
    ownerId: "u-001",
    topics: ["agent", "langchain", "analytics"],
    openPullRequests: 2,
    branchProtection: protection(agentChecks, { signedCommits: true }),
  },
  {
    id: "repo-change-risk",
    name: "change-risk-advisor",
    fullName: `${CICD_ORG}/change-risk-advisor`,
    provider: "GitHub",
    url: `https://github.com/${CICD_ORG}/change-risk-advisor`,
    defaultBranch: "main",
    language: "Python",
    description:
      "Scores change requests for risk and drafts the CAB summary before authorization.",
    visibility: "Private",
    agentId: "agt-change-risk",
    groupId: "g-cab",
    ownerId: "u-004",
    topics: ["agent", "langgraph", "change-management"],
    openPullRequests: 3,
    branchProtection: protection(agentChecks, {
      requiredReviews: 2,
      signedCommits: true,
      enforceAdmins: true,
    }),
  },
  {
    id: "repo-policy-answers",
    name: "policy-answers",
    fullName: `${CICD_ORG}/policy-answers`,
    provider: "GitHub",
    url: `https://github.com/${CICD_ORG}/policy-answers`,
    defaultBranch: "main",
    language: "Python",
    description:
      "Retrieval agent that answers HR and workplace policy questions with citations.",
    visibility: "Private",
    agentId: "agt-hr-answers",
    groupId: "g-hr",
    ownerId: "u-007",
    topics: ["agent", "langchain", "rag"],
    openPullRequests: 1,
    branchProtection: protection(agentChecks, { linearHistory: false }),
  },
  {
    id: "repo-agent-runtime",
    name: "agent-runtime",
    fullName: `${CICD_ORG}/agent-runtime`,
    provider: "GitHub",
    url: `https://github.com/${CICD_ORG}/agent-runtime`,
    defaultBranch: "main",
    language: "Go",
    description:
      "Shared runtime every agent ships on: tool gateway, tracing, guardrail hooks and the model router.",
    visibility: "Internal",
    groupId: "g-cloud",
    ownerId: "u-010",
    topics: ["platform", "runtime", "sdk"],
    openPullRequests: 7,
    branchProtection: protection(
      ["Lint & vet", "Unit tests", "Integration tests", "Build image"],
      { requiredReviews: 2, signedCommits: true, enforceAdmins: true }
    ),
  },
  {
    id: "repo-eval-harness",
    name: "eval-harness",
    fullName: `${CICD_ORG}/eval-harness`,
    provider: "GitHub",
    url: `https://github.com/${CICD_ORG}/eval-harness`,
    defaultBranch: "main",
    language: "Python",
    description:
      "Golden datasets, evaluators and the nightly regression suite behind every release gate.",
    visibility: "Internal",
    groupId: "g-sre",
    ownerId: "u-018",
    topics: ["evals", "datasets", "quality"],
    openPullRequests: 2,
    branchProtection: protection(["Lint & typecheck"], {
      requireCodeOwners: false,
    }),
  },
  {
    id: "repo-portal-web",
    name: "portal-web",
    fullName: `${CICD_ORG}/portal-web`,
    provider: "GitLab",
    url: `https://gitlab.com/${CICD_ORG}/portal-web`,
    defaultBranch: "main",
    language: "TypeScript",
    description:
      "Employee Portal front end and BFF. Hosts the embedded helpdesk and policy assistants.",
    visibility: "Private",
    serviceId: "ci-006",
    groupId: "g-app",
    ownerId: "u-014",
    topics: ["service", "nextjs", "portal"],
    openPullRequests: 9,
    branchProtection: protection(
      ["Lint & typecheck", "Unit tests", "End-to-end tests", "Build image"],
      { requiredReviews: 1 }
    ),
  },
  {
    id: "repo-payments-svc",
    name: "payments-svc",
    fullName: `${CICD_ORG}/payments-svc`,
    provider: "Bitbucket",
    url: `https://bitbucket.org/${CICD_ORG}/payments-svc`,
    defaultBranch: "main",
    language: "Kotlin",
    description:
      "Payments API service. PCI scope: production needs two approvals and emergency changes link their change request.",
    visibility: "Private",
    serviceId: "ci-008",
    groupId: "g-app",
    ownerId: "u-011",
    topics: ["service", "payments", "pci"],
    openPullRequests: 5,
    branchProtection: protection(
      [
        "Lint & static analysis",
        "Unit tests",
        "Integration tests",
        "Security scan",
      ],
      { requiredReviews: 2, signedCommits: true, enforceAdmins: true }
    ),
  },
  {
    id: "repo-platform-infra",
    name: "platform-infra",
    fullName: `${CICD_ORG}/platform-infra`,
    provider: "GitHub",
    url: `https://github.com/${CICD_ORG}/platform-infra`,
    defaultBranch: "main",
    language: "HCL",
    description:
      "Terraform for the clusters, registries and runner fleet the agents and services run on.",
    visibility: "Private",
    serviceId: "ci-012",
    groupId: "g-cloud",
    ownerId: "u-003",
    topics: ["infrastructure", "terraform", "eks"],
    openPullRequests: 2,
    branchProtection: protection(["Terraform plan", "Policy check"], {
      requiredReviews: 2,
      signedCommits: true,
      enforceAdmins: true,
      linearHistory: false,
    }),
  },
]

export function getRepository(id?: string) {
  return repositories.find((r) => r.id === id)
}

const registryByRepo: Record<string, string> = {
  "repo-portal-web": "registry.gitlab.com/agentops",
  "repo-payments-svc": "agentops.jfrog.io/docker",
}

/** Registry path of the container image a repository publishes. */
export function imageNameFor(repoId: string) {
  const repo = getRepository(repoId)
  return `${registryByRepo[repoId] ?? `ghcr.io/${CICD_ORG}`}/${repo?.name ?? repoId}`
}

/** Deterministic digest (64 hex chars, no prefix) of the image built from a commit. */
export function imageDigestFor(sha: string) {
  return hexFor(`digest:${sha}`, 64)
}

/* -------------------------------------------------------------------------- */
/* Runner pools                                                                */
/* -------------------------------------------------------------------------- */

/** Pool seeds; `runnerPools` in `cicd-runners.ts` adds the 24h series. */
export const runnerPoolSeeds: Omit<RunnerPool, "series24h">[] = [
  {
    id: "pool-hosted-linux",
    name: "Hosted Linux",
    kind: "Hosted",
    description:
      "Provider-hosted ephemeral VMs for lint, unit tests and light jobs.",
    labels: ["ubuntu-latest", "linux", "x64"],
    os: "Ubuntu 24.04",
    arch: "x64",
    vcpu: 4,
    ramGb: 16,
    costPerMinute: 0.008,
    ownerGroupId: "g-cloud",
  },
  {
    id: "pool-hosted-arm",
    name: "Hosted ARM",
    kind: "Hosted",
    description: "Graviton VMs for multi-arch builds and the Go test matrix.",
    labels: ["ubuntu-arm64", "linux", "arm64"],
    os: "Ubuntu 24.04",
    arch: "arm64",
    vcpu: 4,
    ramGb: 16,
    costPerMinute: 0.005,
    ownerGroupId: "g-cloud",
  },
  {
    id: "pool-k8s-build",
    name: "Kubernetes build",
    kind: "Kubernetes autoscaled",
    description:
      "Autoscaled pods on eks-prod-east with a warm layer cache for image builds and integration suites.",
    labels: ["k8s-docker", "linux", "x64", "large"],
    os: "Bottlerocket 1.26",
    arch: "x64",
    vcpu: 8,
    ramGb: 32,
    autoscale: { min: 2, max: 12, scaleUpQueueDepth: 3, idleTimeoutMin: 10 },
    costPerMinute: 0.012,
    ownerGroupId: "g-cloud",
  },
  {
    id: "pool-gpu-eval",
    name: "GPU eval",
    kind: "Self-hosted",
    description:
      "Self-hosted GPU nodes that run eval suites against golden datasets.",
    labels: ["gpu-eval", "linux", "x64", "gpu"],
    os: "Ubuntu 22.04",
    arch: "x64",
    vcpu: 16,
    ramGb: 64,
    gpu: "NVIDIA A10G 24 GB",
    costPerMinute: 0.045,
    ownerGroupId: "g-sre",
  },
  {
    id: "pool-deploy",
    name: "In-VPC deployers",
    kind: "Self-hosted",
    description:
      "Locked-down runners inside the production VPC; the only pool with cluster credentials.",
    labels: ["deploy-vpc", "linux", "x64", "protected"],
    os: "Ubuntu 24.04",
    arch: "x64",
    vcpu: 2,
    ramGb: 8,
    costPerMinute: 0.006,
    ownerGroupId: "g-sre",
  },
]

/** Runners seeded per pool; ids are `rnr-<pool>-NN`. */
export const runnerSeedCounts: Record<string, number> = {
  "pool-hosted-linux": 8,
  "pool-hosted-arm": 3,
  "pool-k8s-build": 6,
  "pool-gpu-eval": 3,
  "pool-deploy": 3,
}

export function runnerIdFor(poolId: string, index: number) {
  return `rnr-${poolId.replace(/^pool-/, "")}-${String(index + 1).padStart(2, "0")}`
}

/** Pool that serves a job's `runsOn` label. */
export function poolIdForLabel(label: string) {
  return (
    runnerPoolSeeds.find((p) => p.labels[0] === label)?.id ??
    "pool-hosted-linux"
  )
}

/* -------------------------------------------------------------------------- */
/* Step templates                                                              */
/* -------------------------------------------------------------------------- */

const commands: Record<
  RepoLanguage,
  {
    setup: string
    install: string
    lint: string
    typecheck: string
    test: string
    integration: string
    cachePath: string
    lockfile: string
  }
> = {
  Python: {
    setup: "astral-sh/setup-uv@v6",
    install: "uv sync --frozen",
    lint: "ruff check . && ruff format --check .",
    typecheck: "mypy src",
    test: "pytest -n auto --cov=src --cov-report=xml --junitxml=report.xml",
    integration: "pytest tests/integration -m integration --maxfail=3",
    cachePath: "~/.cache/uv",
    lockfile: "uv.lock",
  },
  TypeScript: {
    setup: "pnpm/action-setup@v4",
    install: "pnpm install --frozen-lockfile",
    lint: "pnpm lint",
    typecheck: "pnpm typecheck",
    test: "pnpm vitest run --coverage --reporter=junit",
    integration: "pnpm playwright test --project=chromium",
    cachePath: "~/.local/share/pnpm/store",
    lockfile: "pnpm-lock.yaml",
  },
  Go: {
    setup: "actions/setup-go@v6",
    install: "go mod download",
    lint: "golangci-lint run ./...",
    typecheck: "go vet ./...",
    test: "go test -race -coverprofile=coverage.out ./...",
    integration: "go test -tags=integration -timeout 20m ./test/...",
    cachePath: "~/go/pkg/mod",
    lockfile: "go.sum",
  },
  Kotlin: {
    setup: "gradle/actions/setup-gradle@v5",
    install: "./gradlew dependencies --offline",
    lint: "./gradlew ktlintCheck detekt",
    typecheck: "./gradlew compileKotlin compileTestKotlin",
    test: "./gradlew test jacocoTestReport",
    integration: "./gradlew integrationTest",
    cachePath: "~/.gradle/caches",
    lockfile: "gradle.lockfile",
  },
  HCL: {
    setup: "hashicorp/setup-terraform@v4",
    install: "terraform init -input=false",
    lint: "tflint --recursive",
    typecheck: "terraform validate",
    test: "terraform test",
    integration: "terraform test -filter=tests/integration",
    cachePath: "~/.terraform.d/plugin-cache",
    lockfile: ".terraform.lock.hcl",
  },
}

const step = (
  id: string,
  name: string,
  weight: number,
  cmd: { run?: string; uses?: string } = {}
): PipelineStepDef => ({ id, name, weight, ...cmd })

const setUp = step("setup", "Set up job", 2)
const checkout = step("checkout", "Checkout", 3, {
  uses: "actions/checkout@v5",
})
const cleanup = step("cleanup", "Post job cleanup", 1)

function toolchain(lang: RepoLanguage): PipelineStepDef[] {
  const c = commands[lang]
  return [
    step("toolchain", `Set up ${lang}`, 4, { uses: c.setup }),
    step("cache", "Restore dependency cache", 3, { uses: "actions/cache@v5" }),
    step("install", "Install dependencies", 14, { run: c.install }),
  ]
}

/** Step list for a job kind in a repo of `lang`. */
export function stepsForKind(
  kind: JobKind,
  lang: RepoLanguage,
  image = "app"
): PipelineStepDef[] {
  const c = commands[lang]
  const body: Record<JobKind, PipelineStepDef[]> = {
    lint: [
      ...toolchain(lang),
      step("lint", "Lint", 30, { run: c.lint }),
      step("typecheck", "Typecheck", 34, { run: c.typecheck }),
    ],
    test: [
      ...toolchain(lang),
      step("test", "Run unit tests", 62, { run: c.test }),
      step("coverage", "Upload coverage", 6, {
        uses: "codecov/codecov-action@v6",
      }),
    ],
    integration: [
      ...toolchain(lang),
      step("services", "Start service containers", 12, {
        run: "docker compose -f ci/compose.yaml up -d --wait",
      }),
      step("integration", "Run integration tests", 60, { run: c.integration }),
      step("logs", "Collect service logs", 4, {
        run: "docker compose -f ci/compose.yaml logs --no-color > service-logs.txt",
      }),
    ],
    build: [
      step("buildx", "Set up Docker Buildx", 4, {
        uses: "docker/setup-buildx-action@v4",
      }),
      step("login", "Log in to registry", 2, {
        uses: "docker/login-action@v4",
      }),
      step("build", "Build image", 70, {
        run: `docker buildx build --cache-from type=registry,ref=$REGISTRY/${image}:cache -t $REGISTRY/${image}:$GIT_SHA --load .`,
      }),
      step("export", "Export image for downstream jobs", 8, {
        run: `docker save $REGISTRY/${image}:$GIT_SHA | zstd -T0 > image.tar.zst`,
      }),
    ],
    publish: [
      step("login", "Log in to registry", 2, {
        uses: "docker/login-action@v4",
      }),
      step("push", "Push image", 30, {
        run: `docker push $REGISTRY/${image}:$GIT_SHA`,
      }),
      step("sign", "Sign image", 12, {
        run: `cosign sign --yes $REGISTRY/${image}@$DIGEST`,
      }),
      step("attest", "Attest build provenance", 12, {
        uses: "actions/attest-build-provenance@v3",
      }),
      step("sbom", "Generate and attach SBOM", 14, {
        run: `syft $REGISTRY/${image}@$DIGEST -o spdx-json > sbom.spdx.json`,
      }),
    ],
    scan: [
      step("vuln", "Scan image for vulnerabilities", 40, {
        run: `trivy image --severity CRITICAL,HIGH --exit-code 1 $REGISTRY/${image}:$GIT_SHA`,
      }),
      step("secrets", "Scan for leaked secrets", 16, {
        run: "gitleaks detect --redact --log-opts=$BASE_SHA..$GIT_SHA",
      }),
      step("licenses", "Check dependency licenses", 14, {
        run: "syft . -o cyclonedx-json | grant check --config .grant.yaml",
      }),
      step("policy", "Evaluate policy gates", 10, {
        run: "conftest test --policy policy/ build-metadata.json",
      }),
    ],
    eval: [
      step("toolchain", "Set up Python", 4, { uses: commands.Python.setup }),
      step("dataset", "Download golden dataset", 8, {
        run: "evalctl dataset pull $EVAL_DATASET --version pinned",
      }),
      step("eval", "Run eval suite", 68, {
        run: "evalctl run --agent $AGENT_ID --candidate $GIT_SHA --parallel 8",
      }),
      step("gate", "Evaluate release gate", 6, {
        run: "evalctl gate --threshold $EVAL_THRESHOLD --fail-on-regression",
      }),
    ],
    verify: [
      step("resolve", "Resolve artifact", 16, {
        run: `crane digest $REGISTRY/${image}:$VERSION`,
      }),
      step("signature", "Verify signature", 24, {
        run: `cosign verify $REGISTRY/${image}@$DIGEST --certificate-identity-regexp $CI_IDENTITY`,
      }),
      step("provenance", "Verify provenance", 20, {
        run: `slsa-verifier verify-image $REGISTRY/${image}@$DIGEST --source-uri $REPO_URL`,
      }),
      step("policy", "Evaluate deployment policy", 22, {
        run: "conftest test --policy policy/deploy release.json",
      }),
    ],
    approval: [step("approval", "Wait for approval", 1)],
    deploy: [
      step("auth", "Assume deploy role", 6, {
        uses: "aws-actions/configure-aws-credentials@v5",
      }),
      step("render", "Render manifests", 10, {
        run: `helm template ${image} deploy/chart -f deploy/values.$ENVIRONMENT.yaml --set image.digest=$DIGEST > rendered.yaml`,
      }),
      step("diff", "Diff against live", 8, {
        run: "kubectl diff -f rendered.yaml || true",
      }),
      step("rollout", "Roll out", 56, {
        run: `kubectl argo rollouts set image ${image} ${image}=$REGISTRY/${image}@$DIGEST && kubectl argo rollouts status ${image} --timeout 15m`,
      }),
      step("record", "Record deployment", 4, {
        run: "deployctl record --environment $ENVIRONMENT --version $VERSION",
      }),
    ],
    smoke: [
      step("smoke", "Run smoke tests", 60, {
        run: "smokectl run --target $ENVIRONMENT_URL --suite smoke",
      }),
      step("slo", "Check SLO probes", 26, {
        run: "smokectl probes --target $ENVIRONMENT_URL --window 2m",
      }),
    ],
    plan: [
      ...toolchain(lang),
      step("validate", "Validate configuration", 10, {
        run: "terraform validate",
      }),
      step("plan", "Plan", 50, {
        run: "terraform plan -lock-timeout=60s -detailed-exitcode -out=tfplan",
      }),
      step("drift", "Report drift", 8, {
        run: "terraform show -json tfplan | driftctl summarize",
      }),
    ],
    package: [
      ...toolchain(lang),
      step("package", "Build package", 40, {
        run: "make package TARGET=$TARGET VERSION=$VERSION",
      }),
      step("upload", "Publish package", 22, {
        run: "make publish TARGET=$TARGET VERSION=$VERSION",
      }),
    ],
    notify: [
      step("notify", "Post summary", 60, {
        run: "notifyctl post --channel $CHANNEL --template pipeline-summary",
      }),
      step("record", "Update linked records", 30, {
        run: "notifyctl link --run $RUN_ID",
      }),
    ],
  }
  if (kind === "approval") return body.approval
  return [
    setUp,
    ...(kind === "notify" ? [] : [checkout]),
    ...body[kind],
    cleanup,
  ]
}

/* -------------------------------------------------------------------------- */
/* Pipeline definitions                                                        */
/* -------------------------------------------------------------------------- */

interface JobOpts extends Partial<
  Pick<
    PipelineJobDef,
    | "needs"
    | "runsOn"
    | "timeoutMin"
    | "manual"
    | "allowFailure"
    | "matrix"
    | "environmentId"
    | "defaultBranchOnly"
  >
> {
  sec: number
}

function jobFactory(lang: RepoLanguage, image: string) {
  return (
    id: string,
    name: string,
    kind: JobKind,
    opts: JobOpts
  ): PipelineJobDef => ({
    id,
    name,
    kind,
    needs: opts.needs ?? [],
    runsOn: opts.runsOn ?? "ubuntu-latest",
    timeoutMin:
      opts.timeoutMin ?? Math.max(5, Math.ceil((opts.sec * 3) / 60 / 5) * 5),
    manual: opts.manual,
    allowFailure: opts.allowFailure,
    matrix: opts.matrix,
    environmentId: opts.environmentId,
    defaultBranchOnly: opts.defaultBranchOnly,
    typicalSec: opts.sec,
    steps: stepsForKind(kind, lang, image),
  })
}

const stage = (
  id: string,
  name: string,
  jobs: PipelineJobDef[]
): PipelineStageDef => ({ id, name, jobs })

const REGISTRY = "ghcr.io/agentops"

interface AgentSeed {
  slug: string
  repoId: string
  agentId: string
  name: string
  ownerId: string
  dataset: string
}

function agentCi(a: AgentSeed, created: number): Pipeline {
  const job = jobFactory("Python", a.slug)
  return {
    id: `pl-${a.slug}-ci`,
    name: `${a.name} · CI`,
    kind: "CI",
    repoId: a.repoId,
    file: ".github/workflows/ci.yml",
    description: `Lint, test, build, scan and smoke-evaluate every change to ${a.name}; main builds are published and rolled to the dev environment.`,
    ownerId: a.ownerId,
    enabled: true,
    triggers: [
      { kind: "push", branches: ["main", "release/**"] },
      { kind: "pull_request", branches: ["main"] },
      { kind: "manual" },
    ],
    stages: [
      stage("verify", "Verify", [
        job("lint", "Lint & typecheck", "lint", { sec: 62 }),
        job("test", "Unit tests", "test", {
          sec: 148,
          matrix: { key: "python", values: ["3.12", "3.13"] },
        }),
      ]),
      stage("build", "Build", [
        job("build", "Build image", "build", {
          sec: 176,
          runsOn: "k8s-docker",
          needs: ["lint", "test"],
        }),
      ]),
      stage("assure", "Assure", [
        job("scan", "Security scan", "scan", { sec: 71, needs: ["build"] }),
        job("eval", "Eval smoke suite", "eval", {
          sec: 232,
          runsOn: "gpu-eval",
          needs: ["build"],
          timeoutMin: 15,
        }),
      ]),
      stage("publish", "Publish", [
        job("publish", "Publish & sign", "publish", {
          sec: 58,
          runsOn: "k8s-docker",
          needs: ["scan", "eval"],
          defaultBranchOnly: true,
        }),
        job("deploy-dev", "Deploy to dev", "deploy", {
          sec: 84,
          runsOn: "deploy-vpc",
          needs: ["publish"],
          environmentId: "env-agents-dev",
          defaultBranchOnly: true,
        }),
      ]),
    ],
    variables: [
      { key: "REGISTRY", value: REGISTRY },
      { key: "AGENT_ID", value: a.agentId },
      { key: "EVAL_DATASET", value: a.dataset },
      { key: "EVAL_THRESHOLD", value: "85" },
      {
        key: "REGISTRY_TOKEN",
        value: "${{ secrets.REGISTRY_TOKEN }}",
        secretId: "sec-registry-token",
      },
      {
        key: "OPENROUTER_API_KEY",
        value: "${{ secrets.OPENROUTER_API_KEY }}",
        secretId: "sec-openrouter-ci",
      },
    ],
    concurrency: { group: "ci-${{ github.ref }}", policy: "cancel", limit: 1 },
    cache: {
      key: "uv-${{ runner.os }}-${{ hashFiles('uv.lock') }}",
      paths: ["~/.cache/uv", ".venv"],
      restoreKeys: ["uv-${{ runner.os }}-"],
    },
    retention: { logsDays: 90, artifactsDays: 30 },
    createdAt: daysAgo(created),
    updatedAt: daysAgo((created % 17) + 2),
  }
}

function agentCd(a: AgentSeed, created: number): Pipeline {
  const job = jobFactory("Python", a.slug)
  return {
    id: `pl-${a.slug}-cd`,
    name: `${a.name} · Deploy`,
    kind: "CD",
    repoId: a.repoId,
    file: ".github/workflows/deploy.yml",
    description: `Promote a signed ${a.name} build through staging, the golden-set eval gate and an approval into both production regions.`,
    ownerId: a.ownerId,
    enabled: true,
    triggers: [
      { kind: "upstream", pipelineId: `pl-${a.slug}-ci` },
      { kind: "tag", pattern: "v*.*.*" },
      { kind: "manual" },
    ],
    stages: [
      stage("prepare", "Prepare", [
        job("verify", "Verify artifact & policy", "verify", { sec: 38 }),
      ]),
      stage("staging", "Staging", [
        job("deploy-staging", "Deploy to staging", "deploy", {
          sec: 112,
          runsOn: "deploy-vpc",
          needs: ["verify"],
          environmentId: "env-agents-staging",
        }),
        job("smoke-staging", "Smoke tests · staging", "smoke", {
          sec: 54,
          needs: ["deploy-staging"],
          environmentId: "env-agents-staging",
        }),
        job("eval-gate", "Eval gate · golden set", "eval", {
          sec: 410,
          runsOn: "gpu-eval",
          needs: ["deploy-staging"],
          timeoutMin: 25,
        }),
      ]),
      stage("approval", "Approval", [
        job("approve-prod", "Approve production", "approval", {
          sec: 1,
          manual: true,
          needs: ["smoke-staging", "eval-gate"],
          environmentId: "env-agents-prod-us",
          timeoutMin: 4320,
        }),
      ]),
      stage("production", "Production", [
        job("deploy-prod-us", "Deploy to production · US", "deploy", {
          sec: 236,
          runsOn: "deploy-vpc",
          needs: ["approve-prod"],
          environmentId: "env-agents-prod-us",
        }),
        job("smoke-prod-us", "Smoke tests · production US", "smoke", {
          sec: 58,
          needs: ["deploy-prod-us"],
          environmentId: "env-agents-prod-us",
        }),
        job("deploy-prod-eu", "Deploy to production · EU", "deploy", {
          sec: 204,
          runsOn: "deploy-vpc",
          needs: ["smoke-prod-us"],
          environmentId: "env-agents-prod-eu",
        }),
      ]),
      stage("finalize", "Finalize", [
        job("notify", "Notify & link release", "notify", {
          sec: 14,
          needs: ["deploy-prod-eu"],
        }),
      ]),
    ],
    variables: [
      { key: "REGISTRY", value: REGISTRY },
      { key: "AGENT_ID", value: a.agentId },
      { key: "EVAL_DATASET", value: a.dataset },
      { key: "EVAL_THRESHOLD", value: "85" },
      { key: "ROLLOUT_STRATEGY", value: "canary" },
      { key: "CANARY_STEPS", value: "5,25,100" },
      {
        key: "DEPLOY_ROLE_ARN",
        value: "${{ secrets.DEPLOY_ROLE_ARN }}",
        secretId: "sec-deploy-role",
      },
    ],
    concurrency: { group: `deploy-${a.slug}`, policy: "queue", limit: 1 },
    retention: { logsDays: 365, artifactsDays: 90 },
    createdAt: daysAgo(created),
    updatedAt: daysAgo((created % 23) + 4),
  }
}

const agentSeeds: AgentSeed[] = [
  {
    slug: "support-triage",
    repoId: "repo-support-triage",
    agentId: "agt-support-triage",
    name: "Support Triage",
    ownerId: "u-002",
    dataset: "support-golden-v7",
  },
  {
    slug: "it-helpdesk",
    repoId: "repo-it-helpdesk",
    agentId: "agt-it-helpdesk",
    name: "IT Helpdesk Copilot",
    ownerId: "u-020",
    dataset: "helpdesk-golden-v4",
  },
  {
    slug: "ops-analyst",
    repoId: "repo-ops-analyst",
    agentId: "agt-ops-analyst",
    name: "Ops Analyst",
    ownerId: "u-001",
    dataset: "ops-questions-v3",
  },
  {
    slug: "change-risk",
    repoId: "repo-change-risk",
    agentId: "agt-change-risk",
    name: "Change Risk Advisor",
    ownerId: "u-004",
    dataset: "change-risk-golden-v5",
  },
  {
    slug: "policy-answers",
    repoId: "repo-policy-answers",
    agentId: "agt-hr-answers",
    name: "Policy Answers",
    ownerId: "u-007",
    dataset: "policy-qa-v6",
  },
]

/** Agents whose repository also has a deploy pipeline. */
const agentsWithCd = new Set(["support-triage", "it-helpdesk", "change-risk"])

function serviceCd(input: {
  id: string
  name: string
  repoId: string
  lang: RepoLanguage
  image: string
  upstream: string
  ownerId: string
  description: string
  strategy: string
  file: string
  created: number
}): Pipeline {
  const job = jobFactory(input.lang, input.image)
  return {
    id: input.id,
    name: input.name,
    kind: "CD",
    repoId: input.repoId,
    file: input.file,
    description: input.description,
    ownerId: input.ownerId,
    enabled: true,
    triggers: [
      { kind: "upstream", pipelineId: input.upstream },
      { kind: "manual" },
    ],
    stages: [
      stage("prepare", "Prepare", [
        job("verify", "Verify artifact & policy", "verify", { sec: 34 }),
      ]),
      stage("staging", "Staging", [
        job("deploy-staging", "Deploy to staging", "deploy", {
          sec: 98,
          runsOn: "deploy-vpc",
          needs: ["verify"],
          environmentId: "env-svc-staging",
        }),
        job("smoke-staging", "Smoke tests · staging", "smoke", {
          sec: 57,
          needs: ["deploy-staging"],
          environmentId: "env-svc-staging",
        }),
      ]),
      stage("approval", "Approval", [
        job("approve-prod", "Approve production", "approval", {
          sec: 1,
          manual: true,
          needs: ["smoke-staging"],
          environmentId: "env-svc-prod",
          timeoutMin: 4320,
        }),
      ]),
      stage("production", "Production", [
        job("deploy-prod", "Deploy to production", "deploy", {
          sec: 214,
          runsOn: "deploy-vpc",
          needs: ["approve-prod"],
          environmentId: "env-svc-prod",
        }),
        job("smoke-prod", "Smoke tests · production", "smoke", {
          sec: 61,
          needs: ["deploy-prod"],
          environmentId: "env-svc-prod",
        }),
      ]),
      stage("finalize", "Finalize", [
        job("notify", "Notify & close change", "notify", {
          sec: 16,
          needs: ["smoke-prod"],
        }),
      ]),
    ],
    variables: [
      {
        key: "REGISTRY",
        value:
          input.image === "portal-web"
            ? "registry.gitlab.com/agentops"
            : "agentops.jfrog.io/docker",
      },
      { key: "ROLLOUT_STRATEGY", value: input.strategy },
      { key: "REQUIRE_CHANGE_TICKET", value: "true" },
      {
        key: "DEPLOY_ROLE_ARN",
        value: "${{ secrets.DEPLOY_ROLE_ARN }}",
        secretId: "sec-deploy-role",
      },
    ],
    concurrency: {
      group: `deploy-${input.image}`,
      policy: "queue",
      limit: 1,
    },
    retention: { logsDays: 365, artifactsDays: 90 },
    createdAt: daysAgo(input.created),
    updatedAt: daysAgo((input.created % 19) + 3),
  }
}

function buildPipelines(): Pipeline[] {
  const out: Pipeline[] = []
  agentSeeds.forEach((a, i) => {
    out.push(agentCi(a, 420 - i * 37))
    if (agentsWithCd.has(a.slug)) out.push(agentCd(a, 380 - i * 31))
  })

  /* ---- Nightly agent evals ---- */
  {
    const job = jobFactory("Python", "eval-harness")
    out.push({
      id: "pl-agent-evals-nightly",
      name: "Agent evals · nightly",
      kind: "Eval",
      repoId: "repo-eval-harness",
      file: ".github/workflows/nightly-evals.yml",
      description:
        "Runs every production agent against its golden dataset each night and publishes scorecards to Evals & Datasets.",
      ownerId: "u-018",
      enabled: true,
      triggers: [
        { kind: "schedule", cron: "0 2 * * *", timezone: "UTC" },
        { kind: "manual" },
      ],
      stages: [
        stage("prepare", "Prepare", [
          job("lint", "Lint & typecheck", "lint", { sec: 41 }),
        ]),
        stage("evaluate", "Evaluate", [
          job("eval", "Eval suite", "eval", {
            sec: 372,
            runsOn: "gpu-eval",
            needs: ["lint"],
            timeoutMin: 30,
            matrix: {
              key: "agent",
              values: [
                "support-triage",
                "it-helpdesk",
                "ops-analyst",
                "change-risk",
              ],
            },
          }),
        ]),
        stage("report", "Report", [
          job("notify", "Publish scorecards", "notify", {
            sec: 22,
            needs: ["eval"],
          }),
        ]),
      ],
      variables: [
        { key: "EVAL_THRESHOLD", value: "85" },
        { key: "EVAL_PARALLELISM", value: "8" },
        { key: "CHANNEL", value: "#agent-quality" },
        {
          key: "OPENROUTER_API_KEY",
          value: "${{ secrets.OPENROUTER_API_KEY }}",
          secretId: "sec-openrouter-ci",
        },
      ],
      concurrency: { group: "nightly-evals", policy: "queue", limit: 1 },
      cache: {
        key: "datasets-${{ hashFiles('datasets.lock') }}",
        paths: ["~/.cache/evalctl"],
        restoreKeys: ["datasets-"],
      },
      retention: { logsDays: 180, artifactsDays: 60 },
      createdAt: daysAgo(310),
      updatedAt: daysAgo(9),
    })
  }

  /* ---- Agent runtime ---- */
  {
    const job = jobFactory("Go", "agent-runtime")
    out.push({
      id: "pl-agent-runtime-ci",
      name: "Agent runtime · CI",
      kind: "CI",
      repoId: "repo-agent-runtime",
      file: ".github/workflows/ci.yml",
      description:
        "Vet, test across Go versions, run the tool-gateway integration suite and build the runtime image.",
      ownerId: "u-010",
      enabled: true,
      triggers: [
        { kind: "push", branches: ["main"] },
        { kind: "pull_request", branches: ["main"] },
      ],
      stages: [
        stage("verify", "Verify", [
          job("lint", "Lint & vet", "lint", { sec: 47 }),
          job("test", "Unit tests", "test", {
            sec: 118,
            runsOn: "ubuntu-arm64",
            matrix: { key: "go", values: ["1.24", "1.25"] },
          }),
        ]),
        stage("integrate", "Integrate", [
          job("integration", "Integration tests", "integration", {
            sec: 296,
            runsOn: "k8s-docker",
            needs: ["lint", "test"],
            timeoutMin: 20,
          }),
        ]),
        stage("build", "Build", [
          job("build", "Build image", "build", {
            sec: 151,
            runsOn: "k8s-docker",
            needs: ["integration"],
          }),
          job("scan", "Security scan", "scan", { sec: 64, needs: ["build"] }),
          job("publish", "Publish & sign", "publish", {
            sec: 52,
            runsOn: "k8s-docker",
            needs: ["scan"],
            defaultBranchOnly: true,
          }),
        ]),
      ],
      variables: [
        { key: "REGISTRY", value: REGISTRY },
        { key: "GOFLAGS", value: "-mod=readonly" },
        { key: "CGO_ENABLED", value: "0" },
        {
          key: "REGISTRY_TOKEN",
          value: "${{ secrets.REGISTRY_TOKEN }}",
          secretId: "sec-registry-token",
        },
      ],
      concurrency: {
        group: "ci-${{ github.ref }}",
        policy: "cancel",
        limit: 1,
      },
      cache: {
        key: "go-${{ runner.os }}-${{ hashFiles('go.sum') }}",
        paths: ["~/go/pkg/mod", "~/.cache/go-build"],
        restoreKeys: ["go-${{ runner.os }}-"],
      },
      retention: { logsDays: 90, artifactsDays: 30 },
      createdAt: daysAgo(540),
      updatedAt: daysAgo(6),
    })
    out.push({
      id: "pl-agent-runtime-release",
      name: "Agent runtime · Release",
      kind: "Release",
      repoId: "repo-agent-runtime",
      file: ".github/workflows/release.yml",
      description:
        "On a version tag, builds and publishes the Python SDK wheel, the TypeScript client and the Helm chart.",
      ownerId: "u-010",
      enabled: true,
      triggers: [{ kind: "tag", pattern: "v*.*.*" }, { kind: "manual" }],
      stages: [
        stage("verify", "Verify", [
          job("test", "Unit tests", "test", {
            sec: 109,
            runsOn: "ubuntu-arm64",
          }),
        ]),
        stage("package", "Package", [
          job("package", "Package", "package", {
            sec: 92,
            needs: ["test"],
            matrix: { key: "target", values: ["wheel", "npm", "helm"] },
          }),
        ]),
        stage("announce", "Announce", [
          job("notify", "Publish release notes", "notify", {
            sec: 18,
            needs: ["package"],
          }),
        ]),
      ],
      variables: [
        { key: "CHANNEL", value: "#platform-releases" },
        {
          key: "PYPI_TOKEN",
          value: "${{ secrets.PYPI_TOKEN }}",
          secretId: "sec-pypi-token",
        },
        {
          key: "NPM_TOKEN",
          value: "${{ secrets.NPM_TOKEN }}",
          secretId: "sec-npm-token",
        },
      ],
      concurrency: { group: "release", policy: "queue", limit: 1 },
      retention: { logsDays: 365, artifactsDays: 365 },
      createdAt: daysAgo(500),
      updatedAt: daysAgo(41),
    })
  }

  /* ---- Portal web ---- */
  {
    const job = jobFactory("TypeScript", "portal-web")
    out.push({
      id: "pl-portal-web-ci",
      name: "Portal web · CI",
      kind: "CI",
      repoId: "repo-portal-web",
      file: ".gitlab-ci.yml",
      description:
        "Typecheck, unit and Playwright end-to-end tests, then build and scan the portal image.",
      ownerId: "u-014",
      enabled: true,
      triggers: [
        { kind: "push", branches: ["main"] },
        { kind: "pull_request", branches: ["main"] },
      ],
      stages: [
        stage("verify", "Verify", [
          job("lint", "Lint & typecheck", "lint", { sec: 58 }),
          job("test", "Unit tests", "test", { sec: 134 }),
        ]),
        stage("e2e", "End to end", [
          job("e2e", "End-to-end tests", "integration", {
            sec: 318,
            runsOn: "k8s-docker",
            needs: ["lint", "test"],
            timeoutMin: 20,
            matrix: { key: "shard", values: ["1/2", "2/2"] },
          }),
        ]),
        stage("build", "Build", [
          job("build", "Build image", "build", {
            sec: 168,
            runsOn: "k8s-docker",
            needs: ["lint", "test"],
          }),
          job("scan", "Security scan", "scan", { sec: 69, needs: ["build"] }),
          job("publish", "Publish & sign", "publish", {
            sec: 49,
            runsOn: "k8s-docker",
            needs: ["scan", "e2e"],
            defaultBranchOnly: true,
          }),
        ]),
      ],
      variables: [
        { key: "REGISTRY", value: "registry.gitlab.com/agentops" },
        { key: "NODE_VERSION", value: "24" },
        { key: "PLAYWRIGHT_WORKERS", value: "4" },
        {
          key: "REGISTRY_TOKEN",
          value: "$REGISTRY_TOKEN",
          secretId: "sec-registry-token",
        },
      ],
      concurrency: {
        group: "ci-$CI_COMMIT_REF_SLUG",
        policy: "cancel",
        limit: 1,
      },
      cache: {
        key: "pnpm-${{ hashFiles('pnpm-lock.yaml') }}",
        paths: ["~/.local/share/pnpm/store", ".next/cache"],
        restoreKeys: ["pnpm-"],
      },
      retention: { logsDays: 90, artifactsDays: 14 },
      createdAt: daysAgo(610),
      updatedAt: daysAgo(3),
    })
    out.push(
      serviceCd({
        id: "pl-portal-web-cd",
        name: "Portal web · Deploy",
        repoId: "repo-portal-web",
        lang: "TypeScript",
        image: "portal-web",
        upstream: "pl-portal-web-ci",
        ownerId: "u-014",
        description:
          "Blue-green deployment of the Employee Portal through staging into production behind a change approval.",
        strategy: "blue-green",
        file: "deploy/.gitlab-ci.yml",
        created: 590,
      })
    )
  }

  /* ---- Payments service ---- */
  {
    const job = jobFactory("Kotlin", "payments-svc")
    out.push({
      id: "pl-payments-svc-ci",
      name: "Payments service · CI",
      kind: "CI",
      repoId: "repo-payments-svc",
      file: "bitbucket-pipelines.yml",
      description:
        "Static analysis, unit and Testcontainers integration suites, image build and a PCI-scoped security scan.",
      ownerId: "u-011",
      enabled: true,
      triggers: [
        { kind: "push", branches: ["main", "hotfix/**"] },
        { kind: "pull_request", branches: ["main"] },
      ],
      stages: [
        stage("verify", "Verify", [
          job("lint", "Lint & static analysis", "lint", { sec: 66 }),
          job("test", "Unit tests", "test", { sec: 206 }),
        ]),
        stage("integrate", "Integrate", [
          job("integration", "Integration tests", "integration", {
            sec: 374,
            runsOn: "k8s-docker",
            needs: ["lint", "test"],
            timeoutMin: 25,
          }),
        ]),
        stage("build", "Build", [
          job("build", "Build image", "build", {
            sec: 194,
            runsOn: "k8s-docker",
            needs: ["integration"],
          }),
          job("scan", "Security scan", "scan", { sec: 83, needs: ["build"] }),
          job("publish", "Publish & sign", "publish", {
            sec: 55,
            runsOn: "k8s-docker",
            needs: ["scan"],
            defaultBranchOnly: true,
          }),
        ]),
      ],
      variables: [
        { key: "REGISTRY", value: "agentops.jfrog.io/docker" },
        { key: "JAVA_VERSION", value: "21" },
        { key: "TESTCONTAINERS_REUSE_ENABLE", value: "true" },
        {
          key: "ARTIFACTORY_TOKEN",
          value: "$ARTIFACTORY_TOKEN",
          secretId: "sec-artifactory-token",
        },
      ],
      concurrency: {
        group: "ci-$BITBUCKET_BRANCH",
        policy: "cancel",
        limit: 1,
      },
      cache: {
        key: "gradle-${{ hashFiles('gradle.lockfile') }}",
        paths: ["~/.gradle/caches", "~/.gradle/wrapper"],
        restoreKeys: ["gradle-"],
      },
      retention: { logsDays: 365, artifactsDays: 90 },
      createdAt: daysAgo(720),
      updatedAt: daysAgo(1),
    })
    out.push(
      serviceCd({
        id: "pl-payments-svc-cd",
        name: "Payments service · Deploy",
        repoId: "repo-payments-svc",
        lang: "Kotlin",
        image: "payments-svc",
        upstream: "pl-payments-svc-ci",
        ownerId: "u-011",
        description:
          "Rolling deployment of the Payments API. Production needs two approvals; emergency changes carry their change request.",
        strategy: "rolling",
        file: "deploy/bitbucket-pipelines.yml",
        created: 700,
      })
    )
  }

  /* ---- Platform infrastructure ---- */
  {
    const job = jobFactory("HCL", "platform-infra")
    out.push({
      id: "pl-platform-drift",
      name: "Platform infra · Drift detection",
      kind: "Scheduled",
      repoId: "repo-platform-infra",
      file: ".github/workflows/drift.yml",
      description:
        "Plans every region each morning and reports resources that drifted from the Terraform state.",
      ownerId: "u-003",
      enabled: false,
      pausedReason:
        "Paused while the eks-prod-east node group is resized under CHG0031104; the plan would fight the change.",
      triggers: [
        { kind: "schedule", cron: "30 5 * * *", timezone: "UTC" },
        { kind: "manual" },
      ],
      stages: [
        stage("plan", "Plan", [
          job("plan", "Terraform plan", "plan", {
            sec: 164,
            matrix: { key: "region", values: ["us-east-1", "eu-west-1"] },
            timeoutMin: 15,
          }),
        ]),
        stage("check", "Check", [
          job("policy", "Policy check", "scan", { sec: 44, needs: ["plan"] }),
        ]),
        stage("report", "Report", [
          job("notify", "Post drift report", "notify", {
            sec: 12,
            needs: ["policy"],
          }),
        ]),
      ],
      variables: [
        { key: "TF_IN_AUTOMATION", value: "true" },
        { key: "CHANNEL", value: "#platform-infra" },
        {
          key: "TF_STATE_ROLE_ARN",
          value: "${{ secrets.TF_STATE_ROLE_ARN }}",
          secretId: "sec-tf-state-role",
        },
      ],
      concurrency: { group: "terraform-state", policy: "queue", limit: 1 },
      cache: {
        key: "terraform-${{ hashFiles('.terraform.lock.hcl') }}",
        paths: ["~/.terraform.d/plugin-cache"],
        restoreKeys: ["terraform-"],
      },
      retention: { logsDays: 90, artifactsDays: 14 },
      createdAt: daysAgo(260),
      updatedAt: daysAgo(2),
    })
  }
  return out
}

export const pipelines: Pipeline[] = buildPipelines()

export function getPipeline(id?: string) {
  return pipelines.find((p) => p.id === id)
}

/** Every job definition of a pipeline in stage order. */
export function pipelineJobs(pipeline: Pipeline): PipelineJobDef[] {
  return pipeline.stages.flatMap((s) => s.jobs)
}

export function pipelinesForRepo(repoId: string, list: Pipeline[] = pipelines) {
  return list.filter((p) => p.repoId === repoId)
}

export const pipelineKinds: Pipeline["kind"][] = [
  "CI",
  "CD",
  "Release",
  "Scheduled",
  "Eval",
]

/** One-line human summary of a trigger, e.g. `push to main, release/**`. */
export function describeTrigger(
  t: PipelineTrigger,
  list: Pipeline[] = pipelines
) {
  switch (t.kind) {
    case "push":
      return `Push to ${t.branches.join(", ")}`
    case "pull_request":
      return `Pull request into ${t.branches.join(", ")}`
    case "tag":
      return `Tag ${t.pattern}`
    case "schedule":
      return `Schedule ${t.cron} (${t.timezone})`
    case "manual":
      return "Manual dispatch"
    case "upstream":
      return `After ${list.find((p) => p.id === t.pipelineId)?.name ?? t.pipelineId}`
  }
}

/* -------------------------------------------------------------------------- */
/* YAML                                                                        */
/* -------------------------------------------------------------------------- */

const q = (s: string) => (/^[\w./-]+$/.test(s) ? s : JSON.stringify(s))
const list = (items: string[]) => `[${items.map(q).join(", ")}]`

/**
 * Pipeline config as YAML, generated from the definition so the config view
 * and the stage graph always agree. `stage` is emitted as a comment-free key
 * the graph groups by; everything else follows the familiar workflow syntax.
 */
export function pipelineYaml(
  pipeline: Pipeline,
  all: Pipeline[] = pipelines
): string {
  const out: string[] = []
  out.push(`# ${pipeline.file}`)
  out.push(`name: ${q(pipeline.name)}`)
  out.push("")
  out.push("on:")
  for (const t of pipeline.triggers) {
    switch (t.kind) {
      case "push":
        out.push("  push:", `    branches: ${list(t.branches)}`)
        if (t.paths) out.push(`    paths: ${list(t.paths)}`)
        break
      case "pull_request":
        out.push("  pull_request:", `    branches: ${list(t.branches)}`)
        break
      case "tag":
        out.push("  release:", `    tags: ${list([t.pattern])}`)
        break
      case "schedule":
        out.push(
          "  schedule:",
          `    - cron: ${JSON.stringify(t.cron)}`,
          `      timezone: ${t.timezone}`
        )
        break
      case "manual":
        out.push("  workflow_dispatch: {}")
        break
      case "upstream":
        out.push(
          "  workflow_run:",
          `    workflows: ${list([all.find((p) => p.id === t.pipelineId)?.name ?? t.pipelineId])}`,
          "    types: [completed]",
          "    branches: [main]"
        )
        break
    }
  }
  out.push("")
  out.push("concurrency:")
  out.push(`  group: ${q(pipeline.concurrency.group)}`)
  out.push(
    `  cancel-in-progress: ${pipeline.concurrency.policy === "cancel"}`,
    `  max-parallel: ${pipeline.concurrency.limit}`
  )
  if (pipeline.variables.length) {
    out.push("", "env:")
    for (const v of pipeline.variables) out.push(`  ${v.key}: ${q(v.value)}`)
  }
  if (pipeline.cache) {
    out.push("", "cache:")
    out.push(`  key: ${q(pipeline.cache.key)}`)
    out.push(`  paths: ${list(pipeline.cache.paths)}`)
    out.push(`  restore-keys: ${list(pipeline.cache.restoreKeys)}`)
  }
  out.push("", `stages: ${list(pipeline.stages.map((s) => s.id))}`)
  out.push("", "jobs:")
  for (const s of pipeline.stages) {
    for (const j of s.jobs) {
      out.push(`  ${j.id}:`)
      out.push(`    name: ${q(j.name)}`)
      out.push(`    stage: ${s.id}`)
      out.push(`    runs-on: ${q(j.runsOn)}`)
      if (j.needs.length) out.push(`    needs: ${list(j.needs)}`)
      out.push(`    timeout-minutes: ${j.timeoutMin}`)
      if (j.defaultBranchOnly)
        out.push("    if: github.ref == 'refs/heads/main'")
      if (j.allowFailure) out.push("    continue-on-error: true")
      if (j.matrix)
        out.push(
          "    strategy:",
          "      fail-fast: false",
          "      matrix:",
          `        ${j.matrix.key}: ${list(j.matrix.values)}`
        )
      if (j.environmentId) out.push(`    environment: ${j.environmentId}`)
      if (j.manual) {
        out.push("    when: manual")
        out.push("")
        continue
      }
      out.push("    steps:")
      for (const st of j.steps) {
        if (st.id === "setup" || st.id === "cleanup") continue
        out.push(`      - name: ${q(st.name)}`)
        if (st.uses) out.push(`        uses: ${st.uses}`)
        if (st.run) out.push(`        run: ${q(st.run)}`)
      }
      out.push("")
    }
  }
  return out.join("\n").trimEnd() + "\n"
}
