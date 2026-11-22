/**
 * Job logs, generated on demand. Nothing is stored: `getJobLog(run, jobId)`
 * rebuilds the same lines every time from the run id, the job and its steps,
 * so a log viewer can call it on every render. For a Running job only the
 * lines up to `job.elapsedSec` are returned, which is what makes "follow"
 * work while the engine advances the run.
 */

import {
  getPipeline,
  getRepository,
  cicdHash,
  hexFor,
  imageDigestFor,
  imageNameFor,
} from "./cicd-core"
import { getRunJob } from "./cicd-sim"
import {
  flakyTestSeeds,
  getTestProfile,
  regressionTests,
} from "./cicd-test-catalog"
import type {
  JobLogStep,
  LogLevel,
  LogLine,
  PipelineRun,
  RepoLanguage,
  RunJob,
  RunStep,
} from "./cicd-types"
import { createRng, int, type Rng } from "./seed"
import { getGroup, getUser } from "./users"

type Raw = [LogLevel, string]

interface Ctx {
  run: PipelineRun
  job: RunJob
  step: RunStep
  rng: Rng
  lang: RepoLanguage
  repoName: string
  fullName: string
  image: string
  sha7: string
  digest: string
  version: string
}

const info = (text: string): Raw => ["info", text]
const cmd = (text: string): Raw => ["cmd", text]
const warn = (text: string): Raw => ["warn", text]
const err = (text: string): Raw => ["error", text]
const dbg = (text: string): Raw => ["debug", text]

const packages: Record<RepoLanguage, number> = {
  Python: 212,
  TypeScript: 1284,
  Go: 87,
  Kotlin: 164,
  HCL: 6,
}

const baseImage: Record<RepoLanguage, string> = {
  Python: "docker.io/library/python:3.13-slim",
  TypeScript: "docker.io/library/node:24-alpine",
  Go: "gcr.io/distroless/static:nonroot",
  Kotlin: "docker.io/library/eclipse-temurin:21-jre",
  HCL: "docker.io/hashicorp/terraform:1.13",
}

function installLines(c: Ctx): Raw[] {
  const n = packages[c.lang]
  switch (c.lang) {
    case "Python":
      return [
        cmd("uv sync --frozen"),
        info(`Resolved ${n} packages in ${int(c.rng, 9, 24)}ms`),
        info(
          `Prepared ${int(c.rng, 0, 6)} packages in ${int(c.rng, 180, 940)}ms`
        ),
        info(`Installed ${n} packages in ${int(c.rng, 310, 620)}ms`),
        dbg(" + langgraph==0.6.4"),
        dbg(" + langchain-core==0.3.72"),
        dbg(" + agentops-runtime==1.19.0"),
      ]
    case "TypeScript":
      return [
        cmd("pnpm install --frozen-lockfile"),
        info("Lockfile is up to date, resolution step is skipped"),
        info(
          `Progress: resolved ${n}, reused ${n}, downloaded 0, added ${n}, done`
        ),
        info(`Done in ${(6 + c.rng() * 5).toFixed(1)}s`),
      ]
    case "Go":
      return [
        cmd("go mod download"),
        dbg("go: downloading google.golang.org/grpc v1.73.1"),
        dbg("go: downloading go.opentelemetry.io/otel v1.38.0"),
        info(`go: ${n} modules verified`),
      ]
    case "Kotlin":
      return [
        cmd("./gradlew dependencies --offline"),
        info("> Task :dependencies UP-TO-DATE"),
        info(`BUILD SUCCESSFUL in ${int(c.rng, 8, 19)}s`),
        info("1 actionable task: 1 up-to-date"),
      ]
    case "HCL":
      return [
        cmd("terraform init -input=false"),
        info("Initializing the backend..."),
        info("Initializing provider plugins..."),
        info(
          "- Reusing previous version of hashicorp/aws from the dependency lock file"
        ),
        info("- Using previously-installed hashicorp/aws v6.14.0"),
        info("Terraform has been successfully initialized!"),
      ]
  }
}

function unitTestLines(c: Ctx, integration: boolean): Raw[] {
  const profile = getTestProfile(c.run.pipelineId)
  const total = integration
    ? (profile?.integrationTests ?? 96)
    : (profile?.tests ?? 500)
  const skipped = integration ? 1 : 3 + (cicdHash(c.run.id) % 12)
  const seconds = Math.max(4, c.step.durationSec - 3)
  const out: Raw[] = []
  if (c.lang === "Python") {
    out.push(
      cmd(
        integration
          ? "pytest tests/integration -m integration --maxfail=3"
          : "pytest -n auto --cov=src --cov-report=xml --junitxml=report.xml"
      ),
      info(
        "============================= test session starts =============================="
      ),
      info("platform linux -- Python 3.13.7, pytest-8.4.2, pluggy-1.6.0"),
      info(`rootdir: /home/runner/work/${c.repoName}/${c.repoName}`),
      info(
        "plugins: xdist-3.8.0, cov-7.0.0, asyncio-1.2.0, rerunfailures-16.0"
      ),
      info("created: 4/4 workers"),
      info(`${total} tests collected`)
    )
    const dirs = [
      "tests/routing",
      "tests/tools",
      "tests/retrieval",
      "tests/flows",
      "tests/guardrails",
      "tests/prompts",
      "tests/memory",
      "tests/scoring",
    ]
    dirs.forEach((d, i) =>
      out.push(
        info(
          `${d}/ ${".".repeat(int(c.rng, 18, 46))} [${String(Math.round(((i + 1) / dirs.length) * 100)).padStart(3)}%]`
        )
      )
    )
    out.push(
      info(
        `======================= ${total - skipped} passed, ${skipped} skipped in ${seconds}.${int(c.rng, 10, 98)}s =======================`
      )
    )
  } else if (c.lang === "TypeScript") {
    out.push(
      cmd(
        integration
          ? "pnpm playwright test --project=chromium"
          : "pnpm vitest run --coverage --reporter=junit"
      )
    )
    if (integration) {
      out.push(info(`Running ${total} tests using 4 workers`))
      for (const f of [
        "e2e/auth/sso.spec.ts",
        "e2e/catalog/order-laptop.spec.ts",
        "e2e/checkout/saved-payment.spec.ts",
        "e2e/assistant/stream.spec.ts",
        "e2e/approvals/inbox.spec.ts",
      ])
        out.push(
          info(`  ✓  [chromium] › ${f} (${(1 + c.rng() * 14).toFixed(1)}s)`)
        )
      out.push(
        info(`  ${total - skipped} passed, ${skipped} skipped (${seconds}s)`)
      )
    } else {
      for (const f of [
        "src/hooks/use-approvals.test.ts",
        "src/components/approval-card.test.tsx",
        "src/lib/format.test.ts",
        "src/features/catalog/cart.test.ts",
        "src/features/assistant/stream.test.ts",
      ])
        out.push(
          info(` ✓ ${f} (${int(c.rng, 4, 38)} tests) ${int(c.rng, 12, 480)}ms`)
        )
      out.push(
        info(
          ` Test Files  ${Math.round(total / 10)} passed (${Math.round(total / 10)})`
        ),
        info(
          `      Tests  ${total - skipped} passed | ${skipped} skipped (${total})`
        ),
        info(`   Duration  ${seconds}.${int(c.rng, 10, 98)}s`)
      )
    }
  } else if (c.lang === "Go") {
    out.push(
      cmd(
        integration
          ? "go test -tags=integration -timeout 20m ./test/..."
          : "go test -race -coverprofile=coverage.out ./..."
      )
    )
    for (const pkg of integration
      ? ["test/gateway", "test/router", "test/tracing"]
      : [
          "internal/router",
          "internal/gateway",
          "internal/guardrails",
          "internal/tracing",
          "pkg/sdk",
        ])
      out.push(
        info(
          `ok  \tgithub.com/${c.fullName}/${pkg}\t${(0.4 + c.rng() * 9).toFixed(3)}s\tcoverage: ${(68 + c.rng() * 22).toFixed(1)}% of statements`
        )
      )
    out.push(info(`PASS: ${total - skipped} tests, ${skipped} skipped`))
  } else {
    out.push(
      cmd(
        c.lang === "HCL"
          ? "terraform test"
          : integration
            ? "./gradlew integrationTest"
            : "./gradlew test jacocoTestReport"
      ),
      info(integration ? "> Task :integrationTest" : "> Task :test")
    )
    for (const t of integration
      ? [
          "RetryHandlerIT > retriesIdempotentCaptureAfterGatewayTimeout() PASSED",
          "LedgerRepositoryIT > concurrentPostingsKeepBalanceConsistent() PASSED",
          "SettlementBatchIT > closesBatchAtCutoffInMerchantTimezone() PASSED",
        ]
      : [
          "RefundServiceTest > partialRefundCannotExceedCapturedAmount() PASSED",
          "WebhookSignatureTest > rejectsReplayedEventOutsideTolerance() PASSED",
          "PaymentIntentTest > idempotencyKeyIsScopedPerMerchant() PASSED",
        ])
      out.push(info(t))
    out.push(
      info(`${total} tests completed, ${skipped} skipped`),
      info(`BUILD SUCCESSFUL in ${Math.floor(seconds / 60)}m ${seconds % 60}s`)
    )
  }
  return out
}

function testFailureLines(c: Ctx): Raw[] {
  const name = c.run.failure?.testName
  const test = [...flakyTestSeeds, ...regressionTests].find(
    (t) => t.pipelineId === c.run.pipelineId && t.name === name
  )
  const flaky = c.run.failure?.category === "Flaky test"
  const out: Raw[] = []
  const label = test ? `${test.file}::${test.name}` : "1 test"
  if (flaky) {
    out.push(warn(`RERUN ${label} (attempt 1 of 2)`))
    out.push(warn(`RERUN ${label} (attempt 2 of 2)`))
  }
  out.push(err(`FAILED ${label}`))
  for (const line of (test?.error ?? "AssertionError").split("\n"))
    out.push(err(`  ${line}`))
  const profile = getTestProfile(c.run.pipelineId)
  out.push(
    err(
      `=========== 1 failed, ${(profile?.tests ?? 500) - 4} passed, 3 skipped${flaky ? ", 2 rerun" : ""} ===========`
    )
  )
  return out
}

function buildLines(c: Ctx): Raw[] {
  const stages = c.lang === "Go" || c.lang === "Kotlin" ? 5 : 6
  const ref = `${c.image}:${c.sha7}`
  const out: Raw[] = [
    cmd(
      `docker buildx build --cache-from type=registry,ref=${c.image}:cache -t ${ref} --load .`
    ),
    info("#1 [internal] load build definition from Dockerfile"),
    info(`#1 transferring dockerfile: ${int(c.rng, 980, 1840)}B done`),
    info(`#2 [internal] load metadata for ${baseImage[c.lang]}`),
    info(`#3 importing cache manifest from ${c.image}:cache`),
    info(
      `#4 [builder 1/${stages}] FROM ${baseImage[c.lang]}@sha256:${hexFor(c.lang, 12)}…`
    ),
    info(`#5 [builder 2/${stages}] WORKDIR /app`),
    info("#5 CACHED"),
    info(`#6 [builder 3/${stages}] COPY dependency manifests ./`),
    info(c.rng() < 0.7 ? "#6 CACHED" : "#6 DONE 0.2s"),
    info(`#7 [builder 4/${stages}] RUN install production dependencies`),
    info(
      `#7 ${(8 + c.rng() * 20).toFixed(2)} installed ${packages[c.lang]} packages`
    ),
    info(`#7 DONE ${(12 + c.rng() * 30).toFixed(1)}s`),
    info(`#8 [builder 5/${stages}] COPY src ./src`),
    info(`#9 [runtime 3/4] COPY --from=builder /app /app`),
    info("#10 exporting to image"),
    info(`#10 exporting layers ${(2 + c.rng() * 6).toFixed(1)}s done`),
    info(`#10 writing image sha256:${c.digest.slice(0, 12)}… done`),
    info(`#10 naming to ${ref} done`),
  ]
  return out
}

function rolloutLines(c: Ctx): Raw[] {
  const env = c.job.environmentId ?? "environment"
  const canary = env.includes("prod") && c.run.pipelineId.includes("-cd")
  const out: Raw[] = [
    cmd(
      `kubectl argo rollouts set image ${c.repoName} ${c.repoName}=${c.image}@sha256:${c.digest.slice(0, 12)}…`
    ),
    info(`rollout "${c.repoName}" image updated`),
  ]
  if (canary)
    for (const [i, w] of [5, 25, 100].entries()) {
      out.push(info(`step ${i + 1}/3: setWeight ${w}`))
      out.push(
        info(
          `analysis run ${c.repoName}-${c.sha7}-${i + 1}: error-rate ${(c.rng() * 0.3).toFixed(2)}% quality ${(88 + c.rng() * 8).toFixed(1)} → Successful`
        )
      )
    }
  else
    for (const n of [1, 2, 3, 4])
      out.push(
        info(
          `Waiting for rollout to finish: ${n} of 4 updated replicas are available...`
        )
      )
  out.push(info(`rollout "${c.repoName}" successfully rolled out to ${env}`))
  return out
}

function evalLines(c: Ctx): Raw[] {
  const cases = 180 + (cicdHash(c.run.pipelineId) % 140)
  const out: Raw[] = [
    cmd("evalctl run --agent $AGENT_ID --candidate $GIT_SHA --parallel 8"),
    info(`Running ${cases} cases with parallelism 8`),
  ]
  for (const share of [0.25, 0.5, 0.75, 1]) {
    const done = Math.round(cases * share)
    out.push(
      info(
        `[${String(done).padStart(3)}/${cases}] pass=${done - int(c.rng, 0, 4)} mean_latency=${(1.4 + c.rng()).toFixed(2)}s cost=$${(done * 0.0041).toFixed(2)}`
      )
    )
  }
  out.push(
    info(
      `groundedness ${(0.9 + c.rng() * 0.08).toFixed(2)}  relevance ${(0.9 + c.rng() * 0.08).toFixed(2)}  tool-accuracy ${(0.88 + c.rng() * 0.1).toFixed(2)}  safety 1.00`
    )
  )
  return out
}

/** Lines of one step when it runs to completion. */
function stepLines(c: Ctx): Raw[] {
  const { run, job, step } = c
  switch (step.id) {
    case "setup":
      return [
        info("Current runner version: '2.329.0'"),
        info(`Runner name: '${job.runnerId ?? "unassigned"}'`),
        info(`Runner label: '${job.runnerLabel}'`),
        info("Prepare workflow directory"),
        info("Prepare all required actions"),
        info(`Complete job name: ${job.name}`),
      ]
    case "checkout":
      return [
        cmd(
          `git fetch --no-tags --prune --depth=1 origin +${run.commit.sha}:refs/remotes/origin/${run.branch}`
        ),
        info(`Syncing repository: ${c.fullName}`),
        info(`remote: Enumerating objects: ${int(c.rng, 380, 2400)}, done.`),
        cmd(`git checkout --progress --force ${run.commit.sha}`),
        info(`HEAD is now at ${c.sha7} ${run.commit.message}`),
      ]
    case "toolchain":
      return [
        info(`Run ${step.name.toLowerCase().replace("set up", "setup")}`),
        info("Found toolchain in tool cache"),
        info("Added tool directory to the path"),
      ]
    case "cache": {
      const hit = c.rng() < 0.86
      const key = `${c.lang.toLowerCase()}-Linux-${hexFor(c.repoName, 16)}`
      return hit
        ? [
            info(`Cache hit for: ${key}`),
            info(
              `Received ${int(c.rng, 90, 420)} MB of cache, ${(60 + c.rng() * 80).toFixed(1)} MBs/sec`
            ),
            info("Cache restored successfully"),
          ]
        : [
            warn(`Cache not found for input keys: ${key}`),
            info("Falling back to a cold install"),
          ]
    }
    case "install":
      return installLines(c)
    case "lint":
      return c.lang === "Python"
        ? [
            cmd("ruff check . && ruff format --check ."),
            info("All checks passed!"),
            info("214 files already formatted"),
          ]
        : c.lang === "TypeScript"
          ? [cmd("pnpm lint"), info("✔ No ESLint warnings or errors")]
          : c.lang === "Go"
            ? [cmd("golangci-lint run ./..."), info("0 issues.")]
            : c.lang === "Kotlin"
              ? [
                  cmd("./gradlew ktlintCheck detekt"),
                  info("> Task :ktlintCheck"),
                  info("> Task :detekt"),
                  info("BUILD SUCCESSFUL in 41s"),
                ]
              : [cmd("tflint --recursive"), info("0 issue(s) found")]
    case "typecheck":
      return c.lang === "Python"
        ? [
            cmd("mypy src"),
            info("Success: no issues found in 214 source files"),
          ]
        : c.lang === "TypeScript"
          ? [cmd("pnpm typecheck"), info("tsc --noEmit"), info("Done in 21.4s")]
          : c.lang === "Go"
            ? [cmd("go vet ./..."), info("ok")]
            : c.lang === "Kotlin"
              ? [
                  cmd("./gradlew compileKotlin compileTestKotlin"),
                  info("> Task :compileKotlin"),
                  info("> Task :compileTestKotlin"),
                  info("BUILD SUCCESSFUL in 58s"),
                ]
              : [
                  cmd("terraform validate"),
                  info("Success! The configuration is valid."),
                ]
    case "test":
      return unitTestLines(c, false)
    case "integration":
      return unitTestLines(c, true)
    case "coverage": {
      const pct = run.tests?.coveragePct
      const profile = getTestProfile(run.pipelineId)
      return [
        info("Uploading coverage report"),
        pct !== undefined && profile && pct < profile.coverageThreshold
          ? warn(
              `Coverage: ${pct}% is below the repository threshold of ${profile.coverageThreshold}%`
            )
          : info(
              `Coverage: ${pct ?? "n/a"}% (threshold ${profile?.coverageThreshold ?? 80}%)`
            ),
        info("Upload complete"),
      ]
    }
    case "services":
      return [
        cmd("docker compose -f ci/compose.yaml up -d --wait"),
        info(" Container ci-postgres-1  Started"),
        info(" Container ci-redis-1  Started"),
        info(" Container ci-provider-stub-1  Started"),
        info(" Container ci-postgres-1  Healthy"),
        info(" Container ci-provider-stub-1  Healthy"),
      ]
    case "logs":
      return [info(`Wrote service-logs.txt (${int(c.rng, 180, 940)} KB)`)]
    case "buildx":
      return [
        info("Booting builder"),
        info(`Name: builder-${hexFor(run.id, 8)}`),
        info("Driver: docker-container"),
        info("Platforms: linux/amd64, linux/arm64"),
      ]
    case "login":
      return [
        info(`Logging into ${c.image.split("/")[0]}...`),
        info("Login Succeeded!"),
      ]
    case "build":
      return buildLines(c)
    case "export":
      return [
        cmd(`docker save ${c.image}:${c.sha7} | zstd -T0 > image.tar.zst`),
        info(`image.tar.zst: ${int(c.rng, 60, 180)}.${int(c.rng, 0, 9)} MB`),
        info("Uploaded image for downstream jobs"),
      ]
    case "push":
      return [
        cmd(`docker push ${c.image}:${c.sha7}`),
        info(`The push refers to repository [${c.image}]`),
        info(`${hexFor(run.id + "l1", 12)}: Layer already exists`),
        info(`${hexFor(run.id + "l2", 12)}: Layer already exists`),
        info(`${hexFor(run.id + "l3", 12)}: Pushed`),
        info(`${hexFor(run.id + "l4", 12)}: Pushed`),
        info(
          `${c.sha7}: digest: sha256:${c.digest} size: ${int(c.rng, 1800, 2900)}`
        ),
      ]
    case "sign":
      return [
        cmd(`cosign sign --yes ${c.image}@sha256:${c.digest.slice(0, 12)}…`),
        info("Generating ephemeral keys..."),
        info("Retrieving signed certificate..."),
        info("Successfully verified SCT..."),
        info(
          `tlog entry created with index: ${148_000_000 + (cicdHash(run.id) % 900_000)}`
        ),
        info(`Pushing signature to: ${c.image}`),
      ]
    case "attest":
      return [
        info(
          `Attestation created for ${c.image}@sha256:${c.digest.slice(0, 12)}…`
        ),
        info("Attestation signature uploaded to the Rekor transparency log"),
        info("SLSA build level: 3"),
      ]
    case "sbom":
      return [
        cmd(
          `syft ${c.image}@sha256:${c.digest.slice(0, 12)}… -o spdx-json > sbom.spdx.json`
        ),
        info(" ✔ Loaded image"),
        info(" ✔ Parsed image"),
        info(` ✔ Cataloged contents [${packages[c.lang]} packages]`),
        info("Attached SBOM attestation to the image"),
      ]
    case "vuln":
      return [
        cmd(
          `trivy image --severity CRITICAL,HIGH --exit-code 1 ${c.image}:${c.sha7}`
        ),
        info("INFO  Vulnerability scanning is enabled"),
        info('INFO  Detected OS  family="debian" version="13.1"'),
        info(`INFO  Number of language-specific files  num=1`),
        info(`${c.image}:${c.sha7} (debian 13.1)`),
        info("Total: 0 (HIGH: 0, CRITICAL: 0)"),
      ]
    case "secrets":
      return [
        cmd("gitleaks detect --redact --log-opts=$BASE_SHA..$GIT_SHA"),
        info(`INF ${int(c.rng, 1, 14)} commits scanned.`),
        info(`INF scan completed in ${int(c.rng, 180, 900)}ms`),
        info("INF no leaks found"),
      ]
    case "licenses":
      return [
        cmd("syft . -o cyclonedx-json | grant check --config .grant.yaml"),
        info(`✔ ${packages[c.lang]} packages checked against the allowlist`),
        info("No denied licenses found"),
      ]
    case "policy":
      return job.kind === "verify"
        ? [
            cmd("conftest test --policy policy/deploy release.json"),
            info(
              "PASS - release.json - deploy - artifact is signed by the CI identity"
            ),
            info(
              "PASS - release.json - deploy - provenance is SLSA level 2 or higher"
            ),
            info(
              "PASS - release.json - deploy - no open critical vulnerabilities"
            ),
            info(
              "PASS - release.json - deploy - target environment is not frozen"
            ),
            info(
              run.links.changeNumber
                ? `PASS - release.json - deploy - change ${run.links.changeNumber} is approved`
                : "PASS - release.json - deploy - standard change, no ticket required"
            ),
            info("5 tests, 5 passed, 0 warnings, 0 failures, 0 exceptions"),
          ]
        : [
            cmd("conftest test --policy policy/ build-metadata.json"),
            info("12 tests, 12 passed, 0 warnings, 0 failures, 0 exceptions"),
          ]
    case "dataset": {
      const dataset =
        getPipeline(run.pipelineId)?.variables.find(
          (v) => v.key === "EVAL_DATASET"
        )?.value ?? `${job.matrixValue ?? c.repoName}-golden`
      return [
        cmd(`evalctl dataset pull ${dataset} --version pinned`),
        info(`Pulling dataset ${dataset}@pinned`),
        info(`${180 + (cicdHash(run.pipelineId) % 140)} cases, 6 evaluators`),
        info("Dataset cached at ~/.cache/evalctl"),
      ]
    }
    case "eval":
      return evalLines(c)
    case "gate": {
      const composite = (86 + (cicdHash(run.id) % 110) / 10).toFixed(1)
      return [
        cmd("evalctl gate --threshold $EVAL_THRESHOLD --fail-on-regression"),
        info(`Composite ${composite} ≥ threshold 85`),
        info("Regressions vs baseline: 0"),
        ...(run.links.evalRunId
          ? [info(`Scorecard published: ${run.links.evalRunId}`)]
          : []),
        info("Gate: PASSED"),
      ]
    }
    case "resolve":
      return [
        cmd(`crane digest ${c.image}:${c.version}`),
        info(`sha256:${c.digest}`),
      ]
    case "signature":
      return [
        cmd(
          `cosign verify ${c.image}@sha256:${c.digest.slice(0, 12)}… --certificate-identity-regexp $CI_IDENTITY`
        ),
        info(`Verification for ${c.image}@sha256:${c.digest.slice(0, 12)}… --`),
        info(
          "The following checks were performed on each of these signatures:"
        ),
        info("  - The cosign claims were validated"),
        info(
          "  - Existence of the claims in the transparency log was verified offline"
        ),
        info(
          "  - The code-signing certificate was verified using trusted certificate authority certificates"
        ),
      ]
    case "provenance":
      return [
        cmd(
          `slsa-verifier verify-image ${c.image}@sha256:${c.digest.slice(0, 12)}… --source-uri $REPO_URL`
        ),
        info(
          `Verified build using builder for ${c.fullName} at commit ${c.sha7}`
        ),
        info("PASSED: SLSA verification passed"),
      ]
    case "auth":
      return [
        info("Assuming role with OIDC"),
        info(
          `Authenticated as assumedRoleId AROA${hexFor(c.repoName, 12).toUpperCase()}:deploy`
        ),
      ]
    case "render":
      return [
        cmd(
          `helm template ${c.repoName} deploy/chart -f deploy/values.${job.environmentId ?? "env"}.yaml --set image.digest=sha256:${c.digest.slice(0, 12)}…`
        ),
        info(`wrote rendered.yaml (${int(c.rng, 9, 18)} resources)`),
      ]
    case "diff":
      return [
        cmd("kubectl diff -f rendered.yaml || true"),
        dbg(
          `-        image: ${c.image}@sha256:${hexFor(run.id + "prev", 12)}…`
        ),
        dbg(`+        image: ${c.image}@sha256:${c.digest.slice(0, 12)}…`),
        dbg(`-        app.kubernetes.io/version: previous`),
        dbg(`+        app.kubernetes.io/version: ${c.version}`),
      ]
    case "rollout":
      return rolloutLines(c)
    case "record":
      return job.kind === "notify"
        ? [
            cmd(`notifyctl link --run ${run.id}`),
            info(
              run.links.releaseId
                ? `Linked ${run.id} to release ${run.links.releaseId}`
                : run.links.changeNumber
                  ? `Updated change ${run.links.changeNumber} with the deployment result`
                  : `Linked ${run.id} to commit ${c.sha7}`
            ),
          ]
        : [
            cmd(
              `deployctl record --environment ${job.environmentId} --version ${c.version}`
            ),
            info(
              `Recorded ${c.version} as the current version of ${c.repoName} in ${job.environmentId}`
            ),
          ]
    case "smoke":
      return [
        cmd("smokectl run --target $ENVIRONMENT_URL --suite smoke"),
        info(`✓ GET /healthz 200 ${int(c.rng, 8, 40)}ms`),
        info(`✓ GET /readyz 200 ${int(c.rng, 8, 40)}ms`),
        info(
          `✓ POST /v1/answer returns a grounded answer ${(1.2 + c.rng()).toFixed(2)}s`
        ),
        info(`✓ tool gateway reachable ${int(c.rng, 40, 190)}ms`),
        info(
          `✓ guardrail hook blocks the canary prompt ${int(c.rng, 200, 700)}ms`
        ),
        info("5 passed"),
      ]
    case "slo":
      return [
        cmd("smokectl probes --target $ENVIRONMENT_URL --window 2m"),
        info("availability 100.00% (target 99.9%)"),
        info(`p95 latency ${(1.4 + c.rng()).toFixed(2)}s (budget 3.00s)`),
        info("error rate 0.00%"),
      ]
    case "validate":
      return [
        cmd("terraform validate"),
        info("Success! The configuration is valid."),
      ]
    case "plan":
      return [
        cmd("terraform plan -lock-timeout=60s -detailed-exitcode -out=tfplan"),
        info("Acquiring state lock. This may take a few moments..."),
        info("module.eks.aws_eks_cluster.this: Refreshing state..."),
        info("module.eks.aws_eks_node_group.build: Refreshing state..."),
        info(
          "module.runners.aws_autoscaling_group.gpu_eval: Refreshing state..."
        ),
        info(
          cicdHash(run.id) % 3 === 0
            ? "Plan: 0 to add, 2 to change, 0 to destroy."
            : "No changes. Your infrastructure matches the configuration."
        ),
      ]
    case "drift":
      return cicdHash(run.id) % 3 === 0
        ? [
            warn("2 resources drifted from the Terraform state:"),
            warn(
              "  ~ module.eks.aws_eks_node_group.build: scaling_config.desired_size 4 → 6"
            ),
            warn(
              "  ~ aws_security_group.runners: ingress rule added outside Terraform"
            ),
          ]
        : [info("No drift detected")]
    case "package":
      return [
        cmd(`make package TARGET=${job.matrixValue} VERSION=${c.version}`),
        info(`Building ${job.matrixValue} package ${c.version}`),
        info(`Successfully built ${job.matrixValue} artifact`),
      ]
    case "upload":
      return [
        cmd(`make publish TARGET=${job.matrixValue} VERSION=${c.version}`),
        info("Uploading distributions"),
        info("100% ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"),
        info(`Published ${c.version}`),
      ]
    case "notify":
      return [
        cmd("notifyctl post --channel $CHANNEL --template pipeline-summary"),
        info("Posted the run summary"),
      ]
    case "approval": {
      const env = job.environmentId
      const out: Raw[] = [
        info(
          `Waiting for ${job.requiredApprovals} approval${job.requiredApprovals === 1 ? "" : "s"}${env ? ` to deploy to ${env}` : ""}`
        ),
      ]
      for (const a of job.approvals)
        out.push(
          (a.status === "Approved" ? info : err)(
            `${a.status} by ${getUser(a.userId)?.name ?? a.userId}${a.comment ? `: ${a.comment}` : ""}`
          )
        )
      return out
    }
    case "cleanup":
      return [info("Post job cleanup."), info("Cleaning up orphan processes")]
    default:
      return [info(step.name)]
  }
}

/** Error output appended at the failing step. */
function failureLines(c: Ctx): Raw[] {
  const failure = c.job.plan.failure
  if (!failure) return [err("Error: Process completed with exit code 1.")]
  const out: Raw[] = []
  switch (failure.category) {
    case "Test failure":
    case "Flaky test":
      out.push(...testFailureLines(c))
      break
    case "Build error":
      out.push(err(failure.message))
      if (c.step.id === "build")
        out.push(
          err("------"),
          err(" > [builder 4/6] RUN install production dependencies:"),
          err("------")
        )
      break
    case "Infrastructure":
      out.push(
        err(`##[error]${failure.message}`),
        err("##[error]The operation was canceled.")
      )
      break
    case "Timeout":
      out.push(
        warn("No output received for 10m0s; the step may be hung"),
        err(`##[error]${failure.message}`)
      )
      break
    case "Policy gate":
      if (failure.gateId === "gate-vuln-critical")
        out.push(
          err("Total: 1 (HIGH: 0, CRITICAL: 1)"),
          err(
            "┌──────────┬────────────────┬──────────┬───────────────────┬───────────────┐"
          ),
          err(
            "│ Library  │ Vulnerability  │ Severity │ Installed Version │ Fixed Version │"
          ),
          err(
            "├──────────┼────────────────┼──────────┼───────────────────┼───────────────┤"
          ),
          err(
            "│ libssl3  │ CVE-2026-31337 │ CRITICAL │ 3.0.13            │ 3.0.16        │"
          ),
          err(
            "└──────────┴────────────────┴──────────┴───────────────────┴───────────────┘"
          )
        )
      out.push(err(`FAIL - ${failure.gateId ?? "policy"} - ${failure.message}`))
      break
    case "Eval gate":
      out.push(
        err(failure.message),
        err("Regressed cases: case-0412, case-0633, case-0907"),
        err("Gate: FAILED")
      )
      break
  }
  out.push(err(`Error: Process completed with exit code ${failure.exitCode}.`))
  return out
}

const VERDICT_STEPS = new Set([
  "gate",
  "policy",
  "vuln",
  "secrets",
  "licenses",
  "signature",
  "provenance",
  "resolve",
])

/**
 * Step-grouped log of one job. Deterministic for a given run and job state.
 * Steps that have not started return no lines; the running step returns the
 * lines emitted so far.
 */
export function getJobLog(run: PipelineRun, jobId: string): JobLogStep[] {
  const job = getRunJob(run, jobId)
  if (!job) return []
  const repo = getRepository(run.repoId)
  const repoName = repo?.name ?? "app"
  let n = 0
  return job.steps.map((step): JobLogStep => {
    const base: JobLogStep = {
      stepId: step.id,
      name: step.name,
      status: step.status,
      startOffsetMs: step.startOffsetSec * 1000,
      durationMs: step.durationSec * 1000,
      lines: [],
    }
    if (step.status === "Pending" || step.status === "Skipped") return base
    const ctx: Ctx = {
      run,
      job,
      step,
      rng: createRng(cicdHash(`log:${run.id}:${job.id}:${step.id}`)),
      lang: repo?.language ?? "Python",
      repoName,
      fullName: repo?.fullName ?? repoName,
      image: imageNameFor(run.repoId),
      sha7: run.commit.sha.slice(0, 7),
      digest: imageDigestFor(run.commit.sha),
      version: run.version ?? run.commit.sha.slice(0, 7),
    }
    let raw = stepLines(ctx)
    const failed = step.status === "Failed" && step.id === job.plan.failStepId
    if (failed && step.id !== "approval") {
      // Verdict steps print their result last, so only the command survives.
      const keep = VERDICT_STEPS.has(step.id)
        ? 1
        : Math.max(1, Math.ceil(raw.length * 0.6))
      raw = [...raw.slice(0, keep), ...failureLines(ctx)]
    }
    if (step.status === "Canceled")
      raw = [
        ...raw.slice(0, Math.max(1, Math.ceil(raw.length / 2))),
        err("##[error]The operation was canceled."),
      ]
    const startMs = step.startOffsetSec * 1000
    const spanMs = Math.max(1, step.durationSec * 1000)
    const visibleUntilMs =
      step.status === "Running" || step.status === "Waiting approval"
        ? job.elapsedSec * 1000
        : Infinity
    const lines: LogLine[] = []
    raw.forEach(([level, text], i) => {
      const offsetMs = Math.round(startMs + (spanMs * i) / raw.length)
      if (offsetMs > visibleUntilMs) return
      lines.push({ n: ++n, offsetMs, level, text })
    })
    return { ...base, lines }
  })
}

/** Flat list of every visible line of a job, for search and download. */
export function flattenJobLog(log: JobLogStep[]): LogLine[] {
  return log.flatMap((s) => s.lines)
}

/** Plain-text rendering of a job log, e.g. for a download button. */
export function jobLogText(run: PipelineRun, jobId: string) {
  return getJobLog(run, jobId)
    .map(
      (s) =>
        `##[group]${s.name}\n${s.lines.map((l) => l.text).join("\n")}\n##[endgroup]`
    )
    .join("\n")
}

/** Names of the approver groups of a gate's environment, for log and UI copy. */
export function approverGroupNames(groupIds: string[]) {
  return groupIds.map((id) => getGroup(id)?.name ?? id)
}
