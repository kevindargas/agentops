# AgentOps documentation

AgentOps is an open source AI agent operations console: a Next.js 16 / shadcn/ui template for operating a fleet of AI agents the way you operate production services. It covers traces, human review, drift and quality monitoring, experiments, a prompt registry, tools and MCP servers, guardrails, evals and release gates, deployments, an audit log, provider routing, budgets and a readiness assessment of 86 controls in six domains, next to the incident, change, request, knowledge, service-health and alert workflows those agents plug into. Everything runs on deterministic sample data with no backend; the [live demo](https://kevindargas.github.io/agentops/) is the static export of `main`.

These docs are written from the code. Where a page quotes a threshold, a count or a key, it names the file the value comes from so you can verify it.

## What the documentation covers

| Section | What you will find |
| --- | --- |
| [Getting started](getting-started.md) | Prerequisites, install, every pnpm script, first-run walkthrough, where the data comes from, environment variables, keyboard shortcuts, deployment notes, browser storage |
| [Operator checklist](operator-checklist.md) | Daily, weekly, pre-release and quarterly checks with the page to open, what good and bad look like and the first action, thresholds taken from the code |
| [Feature guides](#feature-guides) | One page per sidebar entry: what it shows, what you can do, which store it mutates, which deep links it reads |
| [Knowledge base](knowledge-base/README.md) | Glossary, FAQ, troubleshooting, cross-cutting concepts and step-by-step runbooks |
| [Development](#development) | Architecture, conventions, adding a module, theming, testing, wiring real data, deployment, mobile and devices |
| [Screenshots](screenshots/) | The desktop, phone and foldable captures used in the repository README |

## Start here

Pick the path that matches how you arrived.

**I want to see what it does.** Open the [live demo](https://kevindargas.github.io/agentops/), then read the [first run walkthrough](getting-started.md#first-run-walkthrough) and the [Fleet Overview guide](features/agent-operations/fleet-overview.md).

**I am going to operate it.** Read the [Operator checklist](operator-checklist.md) end to end, keep the [Glossary](knowledge-base/glossary.md) open, and work through the runbooks for the situations you expect: [triage a flagged trace](knowledge-base/runbooks/triage-a-flagged-trace.md), [handle a drift signal](knowledge-base/runbooks/handle-a-drift-signal.md), [promote an experiment](knowledge-base/runbooks/promote-an-experiment.md), [roll back a release](knowledge-base/runbooks/roll-back-a-release.md), [respond to a budget breach](knowledge-base/runbooks/respond-to-a-budget-breach.md).

**I am going to build on it.** Read [Architecture](development/architecture.md) and [Conventions](development/conventions.md) first, then [Wiring real data](development/wiring-real-data.md) for the module-by-module contract, [Adding a module](development/adding-a-module.md) when you add a page, and [Deployment](development/deployment.md) before you ship.

**I am assessing our own readiness.** Read the [Readiness Assessment guide](features/govern/readiness-assessment.md), the [readiness scoring concept](knowledge-base/concepts/readiness-scoring.md) and the [run a readiness assessment runbook](knowledge-base/runbooks/run-a-readiness-assessment.md).

## Reading paths

| Reader | Order |
| --- | --- |
| Platform operator running the fleet day to day | [Operator checklist](operator-checklist.md), [Agent Operations guides](#agent-operations), [Govern guides](#govern), [runbooks](knowledge-base/README.md#runbooks) |
| Reviewer working the human review queue | [Review Queue](features/agent-operations/review-queue.md), [triage a flagged trace](knowledge-base/runbooks/triage-a-flagged-trace.md), [evaluation and release gates](knowledge-base/concepts/evaluation-and-release-gates.md) |
| Governance or risk lead | [Guardrails](features/govern/guardrails.md), [Audit Log](features/govern/audit-log.md), [Readiness Assessment](features/govern/readiness-assessment.md), [guardrails and policies](knowledge-base/concepts/guardrails-and-policies.md), [readiness scoring](knowledge-base/concepts/readiness-scoring.md) |
| Release or platform engineer shipping builds | [CI/CD group overview](features/cicd/README.md), [Runs](features/cicd/runs.md), [Environments](features/cicd/environments.md), [Controls](features/cicd/controls.md), then [Deployments](features/govern/deployments.md) for agent releases |
| Service desk or SRE | [Service Management guides](#service-management), [Service Health](features/service-health/service-health.md), [Alerts](features/service-health/alerts.md), [Agents](features/agent-operations/agents.md) for SLOs and error budgets |
| New team member learning the vocabulary | [Glossary](knowledge-base/glossary.md), [FAQ](knowledge-base/faq.md), [traces and spans](knowledge-base/concepts/traces-and-spans.md), [drift and baselines](knowledge-base/concepts/drift-and-baselines.md) |
| Engineer wiring the UI to real systems | [Architecture](development/architecture.md), [Wiring real data](development/wiring-real-data.md), [Testing](development/testing.md), [Deployment](development/deployment.md) |
| Engineer extending or restyling the UI | [Conventions](development/conventions.md), [Adding a module](development/adding-a-module.md), [Theming](development/theming.md), [Mobile and devices](development/mobile-and-devices.md) |

## Feature guides

### Agent Operations

- [Fleet Overview](features/agent-operations/fleet-overview.md): traffic, quality, spend, review volume, outcomes, telemetry health, agents needing attention, kill switch and writes-disabled controls.
- [Agents](features/agent-operations/agents.md): deployed agents with model, tools, owner, health, drift score, run limits, SLO and error budget, rendered state graph.
- [Traces](features/agent-operations/traces.md): every run with spans, tokens, cost, evaluator scores, outcome, lineage and a span waterfall.
- [Review Queue](features/agent-operations/review-queue.md): human review workspace with a four-criterion rubric and approve / flag / correct / skip.
- [Drift & Quality](features/agent-operations/drift-and-quality.md): input, output, quality, tool and cost signals against each agent's baseline.
- [Experiments](features/agent-operations/experiments.md): A/B tests on models, prompts, retrieval and tooling with significance and promotion.
- [Recommendations](features/agent-operations/recommendations.md): evidence-backed model and configuration changes.

### Build

- [Prompts](features/build/prompts.md): registry with immutable versions, labels, line-level diff, variables, per-version parameters and eval scores.
- [Playground](features/build/playground.md): generation-parameter editor, simulated runs, A/B compare, diff against deployed, save as version.
- [Tools & MCP](features/build/tools-and-mcp.md): tool registry, MCP servers with integrity data, agents x risk permission matrix.
- [Knowledge & Memory](features/build/knowledge-and-memory.md): vector indexes, ingestion sources and jobs, memory stores, retrieval quality, test retrieval.
- [Semantic Layer](features/build/semantic-layer.md): governed metrics, dimensions, entities and glossary agents may use.
- [Model Catalog](features/build/model-catalog.md): live OpenRouter catalog with facets, pricing and pin-to-picker.
- [Workflow Automations](features/build/workflow-automations.md): internal workflow agents, proposals, autonomy levels, approval queue.

### Govern

- [Guardrails](features/govern/guardrails.md): policy-as-code rules, violations log, coverage matrix, offline policy tester.
- [Evals & Datasets](features/govern/evals-and-datasets.md): eval runs, case comparison grid, golden datasets, evaluators, release gates.
- [Deployments](features/govern/deployments.md): releases with canary / blue-green / shadow / direct strategies, rollout chart, environments, approvals.
- [Audit Log](features/govern/audit-log.md): append-only, hash-chained record of who changed what.
- [Schedules & Triggers](features/govern/schedules-and-triggers.md): cron schedules, event and webhook triggers, freeze windows, run history.
- [Providers & Routing](features/govern/providers-and-routing.md): provider connections, scoped API keys, routing rules, rate limits.
- [Costs & Budgets](features/govern/costs-and-budgets.md): spend by agent, model and provider, budgets with thresholds and breach actions, forecast, savings.
- [Readiness Assessment](features/govern/readiness-assessment.md): self-assessment against 86 controls in six domains, scoring, framework mappings, sharing.

### CI/CD

Start with the [CI/CD group overview](features/cicd/README.md): how the eight pages connect, the identifiers, the simulation and a delivery checklist.

- [Overview](features/cicd/overview.md): DORA four keys, runs in flight, a ranked attention list, throughput, deployment activity, pipeline health wall, spend.
- [Pipelines](features/cicd/pipelines.md): definitions with stage graph, triggers, variables and settings; manual dispatch; visual and YAML configuration; create from a template.
- [Runs](features/cicd/runs.md): run list with saved views, run record with graph, timeline, failure analysis, log viewer, tests, artifacts and deployment; approve, cancel, re-run.
- [Environments](features/cicd/environments.md): promotion lanes, promote and roll back with a pre-flight checklist, deployment history, approvals, environment locks and protection rules.
- [Artifacts](features/cicd/artifacts.md): registry with signature, SLSA provenance, SBOM and vulnerability findings, runtime exposure, quarantine, retention.
- [Test Insights](features/cicd/test-insights.md): flaky tests with quarantine and owners, coverage against thresholds, suite duration and slowest tests.
- [Runners](features/cicd/runners.md): pools and machines, live capacity grid, queue wait, utilization heatmap, autoscaling estimate, spend.
- [Controls](features/cicd/controls.md): policy gates by environment tier, secrets and variables, freeze windows, branch protection, compliance posture.

### Workspace

- [Overview dashboard](features/workspace/overview-dashboard.md): fleet health, spend, review queue, drift and failing evals, then incidents and changes.
- [My Work](features/workspace/my-work.md): reviews, experiments, assignments and approvals for the signed-in user.
- [Approvals](features/workspace/approvals.md): changes and requests awaiting approval.
- [Analytics](features/workspace/analytics.md): performance analytics and reporting.

### Service Management

- [Incidents](features/service-management/incidents.md)
- [Problems](features/service-management/problems.md)
- [Changes](features/service-management/changes.md)
- [Requests](features/service-management/requests.md)
- [Service Catalog](features/service-management/service-catalog.md)
- [Knowledge](features/service-management/knowledge.md)

### Service Health

- [Service Health](features/service-health/service-health.md)
- [Alerts](features/service-health/alerts.md)

### Administration

- [Users & Groups](features/administration/users-and-groups.md)
- [Settings](features/administration/settings.md)

### Assistant and shell

- [Assistant and shell](features/assistant-and-shell.md): AgentOps Assist panel, command menu, notifications, quick create, theme customizer.

## Knowledge base

- [Knowledge base index](knowledge-base/README.md)
- [Glossary](knowledge-base/glossary.md)
- [FAQ](knowledge-base/faq.md)
- [Troubleshooting](knowledge-base/troubleshooting.md)
- Concepts: [traces and spans](knowledge-base/concepts/traces-and-spans.md), [drift and baselines](knowledge-base/concepts/drift-and-baselines.md), [evaluation and release gates](knowledge-base/concepts/evaluation-and-release-gates.md), [guardrails and policies](knowledge-base/concepts/guardrails-and-policies.md), [deployment strategies](knowledge-base/concepts/deployment-strategies.md), [routing and providers](knowledge-base/concepts/routing-and-providers.md), [model parameters](knowledge-base/concepts/model-parameters.md), [readiness scoring](knowledge-base/concepts/readiness-scoring.md)
- Runbooks: [triage a flagged trace](knowledge-base/runbooks/triage-a-flagged-trace.md), [handle a drift signal](knowledge-base/runbooks/handle-a-drift-signal.md), [promote an experiment](knowledge-base/runbooks/promote-an-experiment.md), [roll back a release](knowledge-base/runbooks/roll-back-a-release.md), [rotate an API key](knowledge-base/runbooks/rotate-an-api-key.md), [respond to a budget breach](knowledge-base/runbooks/respond-to-a-budget-breach.md), [onboard a new agent](knowledge-base/runbooks/onboard-a-new-agent.md), [run a readiness assessment](knowledge-base/runbooks/run-a-readiness-assessment.md)

## Development

- [Architecture](development/architecture.md): folder layout, route groups, server versus client components, shared primitives, data flow, stores, deterministic data
- [Conventions](development/conventions.md): the house rules every change is expected to follow
- [Adding a module](development/adding-a-module.md): the checklist for a new page or record type
- [Theming](development/theming.md): tokens, accents, radius, density, surface, chart palette
- [Testing](development/testing.md): the Vitest suite and what each file protects
- [Wiring real data](development/wiring-real-data.md): types, getters and stores per module, mapping to OpenTelemetry GenAI attributes
- [Deployment](development/deployment.md): server mode, static export, GitHub Pages workflow, caching, security notes
- [Mobile and devices](development/mobile-and-devices.md): breakpoints, safe areas, web app manifest, the device matrix including the iPhone Duo postures, how screenshots are produced

## Screenshots

[docs/screenshots](screenshots/) holds the captures used in the repository README: a desktop hero (`dashboard-desktop.png`), one desktop capture per major page, phone captures (`*-phone.png`) and the iPhone Duo folded and unfolded dashboard. They are regenerated by the screenshot script described in [Mobile and devices](development/mobile-and-devices.md).

## Repository

- [README](../README.md): overview, feature tour, FAQ, stack and deployment summary
- [CONTRIBUTING](../CONTRIBUTING.md), [SECURITY](../SECURITY.md), [LICENSE](../LICENSE) (MIT)
