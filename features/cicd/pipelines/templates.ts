import {
  stepsForKind,
  type JobKind,
  type Pipeline,
  type PipelineJobDef,
  type PipelineKind,
  type PipelineStageDef,
  type PipelineTrigger,
  type Repository,
} from "@/lib/data/cicd"

/**
 * Starting points for the "New pipeline" flow. A template is a pure function
 * of the repository: it returns stages, variables and default triggers, and
 * `buildPipeline` turns the choice into a full definition. The same job
 * builder backs "Add job" on the Configuration tab.
 */

export interface JobOptions {
  sec: number
  needs?: string[]
  runsOn?: string
  timeoutMin?: number
  manual?: boolean
  allowFailure?: boolean
  matrix?: { key: string; values: string[] }
  environmentId?: string
  defaultBranchOnly?: boolean
}

/** Typical duration, runner and label for a job of each kind. */
export const jobKindDefaults: Record<
  JobKind,
  { name: string; sec: number; runsOn: string }
> = {
  lint: { name: "Lint & typecheck", sec: 60, runsOn: "ubuntu-latest" },
  test: { name: "Unit tests", sec: 140, runsOn: "ubuntu-latest" },
  integration: { name: "Integration tests", sec: 280, runsOn: "k8s-docker" },
  build: { name: "Build image", sec: 150, runsOn: "k8s-docker" },
  publish: { name: "Publish & sign", sec: 50, runsOn: "k8s-docker" },
  scan: { name: "Security scan", sec: 65, runsOn: "ubuntu-latest" },
  eval: { name: "Evaluate", sec: 320, runsOn: "gpu-eval" },
  verify: {
    name: "Verify artifact & policy",
    sec: 38,
    runsOn: "ubuntu-latest",
  },
  approval: { name: "Approve", sec: 0, runsOn: "ubuntu-latest" },
  deploy: { name: "Deploy", sec: 90, runsOn: "deploy-vpc" },
  smoke: { name: "Smoke tests", sec: 70, runsOn: "ubuntu-latest" },
  plan: { name: "Plan", sec: 95, runsOn: "deploy-vpc" },
  package: { name: "Package", sec: 55, runsOn: "ubuntu-latest" },
  notify: { name: "Notify", sec: 12, runsOn: "ubuntu-latest" },
}

export function makeJob(
  repo: Repository,
  id: string,
  name: string,
  kind: JobKind,
  opts: JobOptions
): PipelineJobDef {
  return {
    id,
    name,
    kind,
    needs: opts.needs ?? [],
    runsOn: opts.runsOn ?? jobKindDefaults[kind].runsOn,
    timeoutMin:
      opts.timeoutMin ?? Math.max(5, Math.ceil((opts.sec * 3) / 60 / 5) * 5),
    manual: opts.manual,
    allowFailure: opts.allowFailure,
    matrix: opts.matrix,
    environmentId: opts.environmentId,
    defaultBranchOnly: opts.defaultBranchOnly,
    typicalSec: opts.sec,
    steps: stepsForKind(kind, repo.language, repo.name),
  }
}

const stage = (
  id: string,
  name: string,
  jobs: PipelineJobDef[]
): PipelineStageDef => ({ id, name, jobs })

export type TemplateId =
  "node-ci" | "agent-ci" | "container-deploy" | "nightly-eval" | "release-train"

export interface PipelineTemplate {
  id: TemplateId
  name: string
  kind: PipelineKind
  summary: string
  /** What the template is a good fit for. */
  fit: string
  file: string
  suffix: string
  /** Languages the template was written for; others still work. */
  languages: Repository["language"][]
  triggers: (repo: Repository) => PipelineTrigger[]
  stages: (repo: Repository) => PipelineStageDef[]
  variables: (repo: Repository) => Pipeline["variables"]
  cache: (repo: Repository) => Pipeline["cache"]
}

const REGISTRY = "ghcr.io/agentops"

const registryToken = {
  key: "REGISTRY_TOKEN",
  value: "${{ secrets.REGISTRY_TOKEN }}",
  secretId: "sec-registry-token",
}

const matrixFor = (repo: Repository) => {
  switch (repo.language) {
    case "Python":
      return { key: "python", values: ["3.12", "3.13"] }
    case "TypeScript":
      return { key: "node", values: ["22", "24"] }
    case "Go":
      return { key: "go", values: ["1.24", "1.25"] }
    case "Kotlin":
      return { key: "jdk", values: ["21", "25"] }
    default:
      return undefined
  }
}

const cacheFor = (repo: Repository): Pipeline["cache"] => {
  switch (repo.language) {
    case "Python":
      return {
        key: "uv-${{ runner.os }}-${{ hashFiles('uv.lock') }}",
        paths: ["~/.cache/uv", ".venv"],
        restoreKeys: ["uv-${{ runner.os }}-"],
      }
    case "TypeScript":
      return {
        key: "pnpm-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}",
        paths: ["~/.local/share/pnpm/store", ".next/cache"],
        restoreKeys: ["pnpm-${{ runner.os }}-"],
      }
    case "Go":
      return {
        key: "go-${{ runner.os }}-${{ hashFiles('go.sum') }}",
        paths: ["~/go/pkg/mod", "~/.cache/go-build"],
        restoreKeys: ["go-${{ runner.os }}-"],
      }
    case "Kotlin":
      return {
        key: "gradle-${{ runner.os }}-${{ hashFiles('**/*.gradle.kts') }}",
        paths: ["~/.gradle/caches", "~/.gradle/wrapper"],
        restoreKeys: ["gradle-${{ runner.os }}-"],
      }
    default:
      return undefined
  }
}

/** First environment of the lane the repository deploys to. */
const devEnvFor = (repo: Repository) =>
  repo.agentId ? "env-agents-dev" : "env-svc-staging"

export const pipelineTemplates: PipelineTemplate[] = [
  {
    id: "node-ci",
    name: "Service CI",
    kind: "CI",
    summary: "Lint, test across runtime versions, build and scan.",
    fit: "Web apps and services that need a fast pull request check.",
    file: ".github/workflows/ci.yml",
    suffix: "CI",
    languages: ["TypeScript", "Go", "Kotlin"],
    triggers: (repo) => [
      { kind: "push", branches: [repo.defaultBranch] },
      { kind: "pull_request", branches: [repo.defaultBranch] },
      { kind: "manual" },
    ],
    stages: (repo) => [
      stage("verify", "Verify", [
        makeJob(repo, "lint", "Lint & typecheck", "lint", { sec: 58 }),
        makeJob(repo, "test", "Unit tests", "test", {
          sec: 132,
          matrix: matrixFor(repo),
        }),
      ]),
      stage("build", "Build", [
        makeJob(repo, "build", "Build", "build", {
          sec: 141,
          needs: ["lint", "test"],
        }),
        makeJob(repo, "scan", "Security scan", "scan", {
          sec: 61,
          needs: ["build"],
        }),
      ]),
    ],
    variables: () => [{ key: "CI", value: "true" }],
    cache: cacheFor,
  },
  {
    id: "agent-ci",
    name: "Agent CI with eval gate",
    kind: "CI",
    summary: "Test, build, scan, then block on a golden-set evaluation.",
    fit: "Agents: a change cannot merge when quality drops below the gate.",
    file: ".github/workflows/ci.yml",
    suffix: "CI",
    languages: ["Python"],
    triggers: (repo) => [
      { kind: "push", branches: [repo.defaultBranch, "release/**"] },
      { kind: "pull_request", branches: [repo.defaultBranch] },
      { kind: "manual" },
    ],
    stages: (repo) => [
      stage("verify", "Verify", [
        makeJob(repo, "lint", "Lint & typecheck", "lint", { sec: 62 }),
        makeJob(repo, "test", "Unit tests", "test", {
          sec: 148,
          matrix: matrixFor(repo),
        }),
      ]),
      stage("build", "Build", [
        makeJob(repo, "build", "Build image", "build", {
          sec: 156,
          needs: ["lint", "test"],
        }),
        makeJob(repo, "scan", "Security scan", "scan", {
          sec: 66,
          needs: ["build"],
        }),
      ]),
      stage("evaluate", "Evaluate", [
        makeJob(repo, "eval", "Golden-set eval gate", "eval", {
          sec: 318,
          needs: ["build"],
          timeoutMin: 25,
        }),
      ]),
      stage("publish", "Publish", [
        makeJob(repo, "publish", "Publish & sign", "publish", {
          sec: 52,
          needs: ["scan", "eval"],
          defaultBranchOnly: true,
        }),
      ]),
    ],
    variables: () => [
      { key: "REGISTRY", value: REGISTRY },
      { key: "EVAL_DATASET", value: "golden-set" },
      { key: "EVAL_MIN_SCORE", value: "85" },
      registryToken,
    ],
    cache: cacheFor,
  },
  {
    id: "container-deploy",
    name: "Container build and deploy",
    kind: "CI",
    summary: "Build, scan, sign and publish an image, then roll it out.",
    fit: "Services that ship every green build of the default branch.",
    file: ".github/workflows/build-deploy.yml",
    suffix: "Build & deploy",
    languages: ["Go", "Kotlin", "TypeScript", "Python"],
    triggers: (repo) => [
      { kind: "push", branches: [repo.defaultBranch] },
      { kind: "manual" },
    ],
    stages: (repo) => [
      stage("build", "Build", [
        makeJob(repo, "build", "Build image", "build", { sec: 151 }),
        makeJob(repo, "scan", "Security scan", "scan", {
          sec: 64,
          needs: ["build"],
        }),
        makeJob(repo, "publish", "Publish & sign", "publish", {
          sec: 52,
          needs: ["scan"],
          defaultBranchOnly: true,
        }),
      ]),
      stage("deploy", "Deploy", [
        makeJob(repo, "deploy", "Deploy", "deploy", {
          sec: 88,
          needs: ["publish"],
          environmentId: devEnvFor(repo),
          defaultBranchOnly: true,
        }),
        makeJob(repo, "smoke", "Smoke tests", "smoke", {
          sec: 71,
          needs: ["deploy"],
          environmentId: devEnvFor(repo),
          defaultBranchOnly: true,
        }),
      ]),
    ],
    variables: () => [{ key: "REGISTRY", value: REGISTRY }, registryToken],
    cache: cacheFor,
  },
  {
    id: "nightly-eval",
    name: "Scheduled nightly eval",
    kind: "Eval",
    summary: "Run the full evaluation suite every night and report drift.",
    fit: "Catching quality regressions that no single change explains.",
    file: ".github/workflows/nightly-eval.yml",
    suffix: "Nightly eval",
    languages: ["Python"],
    triggers: () => [
      { kind: "schedule", cron: "0 2 * * *", timezone: "UTC" },
      { kind: "manual" },
    ],
    stages: (repo) => [
      stage("prepare", "Prepare", [
        makeJob(repo, "package", "Package harness", "package", { sec: 54 }),
      ]),
      stage("evaluate", "Evaluate", [
        makeJob(repo, "eval", "Full evaluation", "eval", {
          sec: 412,
          needs: ["package"],
          timeoutMin: 45,
          matrix: { key: "suite", values: ["quality", "safety", "latency"] },
        }),
      ]),
      stage("report", "Report", [
        makeJob(repo, "notify", "Publish report", "notify", {
          sec: 14,
          needs: ["eval"],
        }),
      ]),
    ],
    variables: () => [
      { key: "EVAL_DATASET", value: "full" },
      { key: "EVAL_MIN_SCORE", value: "85" },
    ],
    cache: cacheFor,
  },
  {
    id: "release-train",
    name: "Release train",
    kind: "Release",
    summary: "Cut a tagged release: verify, package, approve, publish.",
    fit: "Versioned libraries and runtimes released on a cadence.",
    file: ".github/workflows/release.yml",
    suffix: "Release",
    languages: ["Go", "Python", "TypeScript", "Kotlin"],
    triggers: () => [{ kind: "tag", pattern: "v*.*.*" }, { kind: "manual" }],
    stages: (repo) => [
      stage("verify", "Verify", [
        makeJob(repo, "test", "Unit tests", "test", { sec: 138 }),
        makeJob(repo, "integration", "Integration tests", "integration", {
          sec: 284,
          timeoutMin: 20,
        }),
      ]),
      stage("package", "Package", [
        makeJob(repo, "build", "Build image", "build", {
          sec: 149,
          needs: ["test", "integration"],
        }),
        makeJob(repo, "scan", "Security scan", "scan", {
          sec: 63,
          needs: ["build"],
        }),
      ]),
      stage("release", "Release", [
        makeJob(repo, "approve-release", "Approve release", "approval", {
          sec: 0,
          needs: ["scan"],
          manual: true,
          timeoutMin: 1440,
        }),
        makeJob(repo, "publish", "Publish & sign", "publish", {
          sec: 55,
          needs: ["approve-release"],
        }),
        makeJob(repo, "notify", "Announce release", "notify", {
          sec: 12,
          needs: ["publish"],
        }),
      ]),
    ],
    variables: () => [{ key: "REGISTRY", value: REGISTRY }, registryToken],
    cache: cacheFor,
  },
]

export function getTemplate(id: string) {
  return pipelineTemplates.find((t) => t.id === id) ?? pipelineTemplates[0]
}

/** Template that suits a repository best: the first written for its language. */
export function suggestedTemplate(repo: Repository | undefined) {
  if (!repo) return pipelineTemplates[0]
  if (repo.agentId) return getTemplate("agent-ci")
  return (
    pipelineTemplates.find((t) => t.languages[0] === repo.language) ??
    pipelineTemplates[0]
  )
}

const providerDir: Record<Repository["provider"], (file: string) => string> = {
  GitHub: (file) => file,
  GitLab: (file) => file.replace(".github/workflows/", ".gitlab/ci/"),
  Bitbucket: (file) =>
    file.replace(".github/workflows/", ".bitbucket/pipelines/"),
}

export interface PipelineDraft {
  templateId: TemplateId
  repoId: string
  name: string
  triggers: PipelineTrigger[]
}

/** Full definition for a draft. `id` and timestamps come from the caller. */
export function buildPipeline(
  draft: PipelineDraft,
  repo: Repository,
  meta: { id: string; ownerId: string; at: string }
): Pipeline {
  const template = getTemplate(draft.templateId)
  return {
    id: meta.id,
    name: draft.name.trim() || defaultPipelineName(template, repo),
    kind: template.kind,
    repoId: repo.id,
    file: providerDir[repo.provider](template.file),
    description: `${template.summary} Created from the ${template.name} template.`,
    ownerId: meta.ownerId,
    enabled: true,
    triggers: draft.triggers,
    stages: template.stages(repo),
    variables: template.variables(repo),
    concurrency: {
      group: `${template.id}-\${{ github.ref }}`,
      policy: template.kind === "CI" ? "cancel" : "queue",
      limit: 1,
    },
    cache: template.cache(repo),
    retention: { logsDays: 90, artifactsDays: 30 },
    createdAt: meta.at,
    updatedAt: meta.at,
  }
}

export function defaultPipelineName(
  template: PipelineTemplate,
  repo: Repository
) {
  const base = repo.name
    .split("-")
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ")
  return `${base} · ${template.suffix}`
}
