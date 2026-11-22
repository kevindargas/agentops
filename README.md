# AgentOps

**AgentOps is an open source AI agent operations console: an LLMOps dashboard for agent observability, traces, human review, a prompt registry, guardrails, evaluations and release gates, canary deployments, cost governance and a readiness assessment, built with Next.js 16, React 19, TypeScript and shadcn/ui, with no backend required.**

[![Deploy to GitHub Pages](https://github.com/kevindargas/agentops/actions/workflows/pages.yml/badge.svg)](https://github.com/kevindargas/agentops/actions/workflows/pages.yml)
[![CI](https://github.com/kevindargas/agentops/actions/workflows/ci.yml/badge.svg)](https://github.com/kevindargas/agentops/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-Base_UI-000000)](https://ui.shadcn.com)
[![No backend required](https://img.shields.io/badge/backend-none_required-success)](#privacy-and-data)

## Live demo

**[Open the AgentOps live demo](https://kevindargas.github.io/agentops/)**

Everything runs client-side on deterministic sample data. There is no server, no database, no API key and no telemetry: nothing you click leaves the browser. The demo is the static export of `main`, rebuilt by GitHub Actions on every push.

## Screenshots

![AgentOps overview dashboard on desktop: fleet health, spend, review queue, drift and failing evals](docs/screenshots/dashboard-desktop.png)

### Phone

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/dashboard-phone.png" width="240" alt="Overview dashboard on a phone"><br><sub>Overview dashboard</sub></td>
    <td align="center"><img src="docs/screenshots/traces-phone.png" width="240" alt="Traces list on a phone"><br><sub>Traces</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/review-queue-phone.png" width="240" alt="Human review queue on a phone"><br><sub>Review Queue</sub></td>
    <td align="center"><img src="docs/screenshots/guardrails-phone.png" width="240" alt="Guardrails policies on a phone"><br><sub>Guardrails</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/readiness-phone.png" width="240" alt="Readiness assessment on a phone"><br><sub>Readiness Assessment</sub></td>
    <td align="center"><img src="docs/screenshots/incidents-phone.png" width="240" alt="Incidents list on a phone"><br><sub>Incidents</sub></td>
  </tr>
</table>

### Desktop

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/fleet-overview-desktop.png" alt="Fleet Overview: traffic, quality, spend, outcomes, telemetry health and emergency controls"><br><sub>Fleet Overview with kill switch and writes-disabled controls</sub></td>
    <td align="center"><img src="docs/screenshots/traces-desktop.png" alt="Traces table with spans, tokens, cost, evaluator scores and outcomes"><br><sub>Traces: every agent run with tokens, cost and outcome</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/trace-detail-desktop.png" alt="Trace detail with a span waterfall"><br><sub>Trace detail with span waterfall and lineage</sub></td>
    <td align="center"><img src="docs/screenshots/review-queue-desktop.png" alt="Review Queue with a four-criterion rubric"><br><sub>Review Queue: keyboard-driven human review</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/prompts-desktop.png" alt="Prompt registry with versions, labels and diff"><br><sub>Prompt registry with immutable versions and line diff</sub></td>
    <td align="center"><img src="docs/screenshots/playground-desktop.png" alt="Playground with generation-parameter editor and A/B compare"><br><sub>Playground: parameters, simulated runs, A/B compare</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/guardrails-desktop.png" alt="Guardrails policies, violations and coverage"><br><sub>Guardrails as policy-as-code with violations and coverage</sub></td>
    <td align="center"><img src="docs/screenshots/evals-desktop.png" alt="Evals and datasets with release gates"><br><sub>Evals and Datasets with release gates</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/deployments-desktop.png" alt="Deployments with canary rollout chart and environments"><br><sub>Deployments: canary, blue-green, shadow and direct</sub></td>
    <td align="center"><img src="docs/screenshots/costs-desktop.png" alt="Costs and budgets with forecast and breach actions"><br><sub>Costs and Budgets with forecast and breach actions</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/readiness-desktop.png" alt="Readiness assessment scoring 86 controls across six domains"><br><sub>Readiness Assessment: 86 controls, six domains, framework mappings</sub></td>
    <td align="center"><img src="docs/screenshots/incidents-desktop.png" alt="Incidents list with priority, state and SLA"><br><sub>Incidents: the service-management side the agents plug into</sub></td>
  </tr>
</table>

### Foldable layout

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/dashboard-iphone-duo-unfolded.png" alt="Overview dashboard on the iPhone Duo inner display, unfolded"><br><sub>iPhone Duo, inner display (669 CSS px wide)</sub></td>
    <td align="center"><img src="docs/screenshots/dashboard-iphone-duo-folded.png" width="240" alt="Overview dashboard on the iPhone Duo outer display, folded"><br><sub>iPhone Duo, outer display (382 CSS px wide)</sub></td>
  </tr>
</table>

## What AgentOps is

AgentOps is a UI template for operating a fleet of AI agents the way you operate production services. Deployed agents get traces with spans, tokens, cost and evaluator scores; a human review queue with a rubric; drift and quality monitoring against a baseline; A/B experiments with a significance threshold; a prompt registry with immutable versions; a tool and MCP server registry with a permission matrix; guardrails as policy-as-code; evals, golden datasets and release gates; canary, blue-green and shadow deployments; an append-only hash-chained audit log; provider routing and scoped API keys; budgets with breach actions; and a readiness assessment that scores 86 controls across six domains with mappings to OWASP, NIST, the EU AI Act, OpenTelemetry GenAI conventions and ISO/IEC 42001. Next to that sit the incident, problem, change, request, knowledge, service-health and alert workflows those agents plug into.

It is built in the shadcn/ui style: every component lives in your codebase, is themed through CSS variables and can be edited freely. All data is deterministic sample data generated at build time, so the app runs with no backend, no keys and no environment variables, and every page is a static HTML file in the export. The intended use is to clone it, keep the types and the pages, and wire `lib/data` to your own telemetry, eval service, gateway and ITSM tool. See [Wiring real data](#wiring-real-data).

## Who it is for

- **Platform teams running LangGraph, LangChain, OpenAI Agents SDK or custom agents in production** who need one console for traces, review, drift, experiments, prompts, tools, releases and spend instead of five browser tabs.
- **AI governance and risk leads** who need guardrail coverage, an audit trail, release gates and a scored readiness assessment they can share with auditors.
- **SRE and service desk teams** who treat agents as services: SLOs and error budgets per agent, incidents and changes linked to the systems agents depend on, alerts and service health in the same shell.
- **Teams that need an internal tool template**: a complete Next.js 16 / shadcn/ui application with a data table, record pages, sheets, charts, a command menu, an assistant panel, a theme customizer and 29 test files to copy from.

## Feature tour

The sidebar is organised in eight groups plus the assistant. Each page below has its own guide under [docs/features](docs/README.md#feature-guides).

### Agent Operations

Agent observability and day-to-day operation of the fleet: traffic, quality, spend, review volume, outcomes, telemetry health and emergency controls (kill switch and writes disabled, both behind a confirmation); eight sample agents with model, tools, owner, health, drift score, run limits, SLO and error budget, a rendered state graph and a configuration panel; 140 traces with spans, tokens, cost, evaluator scores, outcome, flags and lineage in a waterfall; a human-in-the-loop review queue with a four-criterion rubric and keyboard-driven approve, flag, correct and skip (58 items, 36 pending in the sample); drift signals against each agent's baseline; experiments with per-variant metrics and a 0.95 significance threshold; recommendations backed by shadow evals that draft an A/B test.

- [Fleet Overview](docs/features/agent-operations/fleet-overview.md)
- [Agents](docs/features/agent-operations/agents.md)
- [Traces](docs/features/agent-operations/traces.md)
- [Review Queue](docs/features/agent-operations/review-queue.md)
- [Drift & Quality](docs/features/agent-operations/drift-and-quality.md)
- [Experiments](docs/features/agent-operations/experiments.md)
- [Recommendations](docs/features/agent-operations/recommendations.md)

### Build

Prompt management and agent configuration: a prompt registry with immutable versions, labels, line-level diff, attached guardrails and per-version generation parameters; a playground with the full parameter editor, deterministic simulated runs, A/B compare and save-as-version; a tools and MCP registry with JSON-schema tools, risk and approval policy, MCP server integrity and an agents x risk permission matrix exported as `tool-policy.json`; knowledge and memory with vector indexes, ingestion jobs, memory stores and retrieval quality; a semantic layer of governed metrics and entities; a model catalog backed by live OpenRouter data; and workflow automations with internal agents, autonomy levels and an approval queue.

- [Prompts](docs/features/build/prompts.md)
- [Playground](docs/features/build/playground.md)
- [Tools & MCP](docs/features/build/tools-and-mcp.md)
- [Knowledge & Memory](docs/features/build/knowledge-and-memory.md)
- [Semantic Layer](docs/features/build/semantic-layer.md)
- [Model Catalog](docs/features/build/model-catalog.md)
- [Workflow Automations](docs/features/build/workflow-automations.md)

### Govern

AI governance, safety and cost control: guardrails as policy-as-code with a violations log, coverage matrix and offline policy tester; evals and datasets with runs, case grids, golden datasets, eight evaluator types and release gates at a composite score of 85; deployments with canary (5, 25, 100 percent), blue-green, shadow and direct strategies, rollout chart, environments matrix and approvals with gate reasons; an append-only hash-chained audit log of 140 seeded events that your own session actions extend; schedules and triggers with cron, event and webhook triggers and freeze windows; providers and routing with scoped keys, a rotation grace period, five routing strategies and rate limits; costs and budgets with breach actions, forecast, savings opportunities and CSV export; and a readiness assessment scoring 86 controls across Visibility, Quality, Drift, Safety, Cost & Performance and Governance, with framework mappings and shareable results.

- [Guardrails](docs/features/govern/guardrails.md)
- [Evals & Datasets](docs/features/govern/evals-and-datasets.md)
- [Deployments](docs/features/govern/deployments.md)
- [Audit Log](docs/features/govern/audit-log.md)
- [Schedules & Triggers](docs/features/govern/schedules-and-triggers.md)
- [Providers & Routing](docs/features/govern/providers-and-routing.md)
- [Costs & Budgets](docs/features/govern/costs-and-budgets.md)
- [Readiness Assessment](docs/features/govern/readiness-assessment.md)

### CI/CD

Delivery for the agents and the services around them: an overview with the DORA four keys, runs in flight, a ranked attention list and a pipeline health wall; pipelines with a stage graph, triggers, variables, visual and YAML configuration and creation from templates; runs with a live graph, a timeline, failure analysis, a searchable log viewer, tests, artifacts and deployment; environments with promotion lanes, a pre-flight checklist before every promotion, rollback, approvals and locks; an artifact registry with signatures, SLSA provenance, SBOM, vulnerability findings, quarantine and retention; test insights for flaky tests, coverage and slow suites; runners with a live capacity grid, queue wait, a utilization heatmap and an autoscaling estimate; and controls with policy gates per environment tier, secrets, freeze windows, branch protection and a compliance posture score. A client-side simulation advances runs and rollouts, so a run started on one page moves on all of them.

- [CI/CD group overview](docs/features/cicd/README.md)
- [Overview](docs/features/cicd/overview.md)
- [Pipelines](docs/features/cicd/pipelines.md)
- [Runs](docs/features/cicd/runs.md)
- [Environments](docs/features/cicd/environments.md)
- [Artifacts](docs/features/cicd/artifacts.md)
- [Test Insights](docs/features/cicd/test-insights.md)
- [Runners](docs/features/cicd/runners.md)
- [Controls](docs/features/cicd/controls.md)

### Workspace

The personal layer: an overview dashboard with fleet health, spend, review queue depth, drift and failing evals followed by incidents and changes; My Work with reviews, experiments, assignments and approvals for the signed-in user; an approvals inbox that shares one store with the change record; and analytics.

- [Overview dashboard](docs/features/workspace/overview-dashboard.md)
- [My Work](docs/features/workspace/my-work.md)
- [Approvals](docs/features/workspace/approvals.md)
- [Analytics](docs/features/workspace/analytics.md)

### Service Management

ITSM workflows for the systems agents depend on: incidents, problems, changes (with a calendar, CAB view and shared freeze windows), requests (REQ, RITM, SCTASK), a service catalog and a knowledge base, each with a create sheet reachable from quick create (`?new=1`) and a per-module session store. The systems and services themselves live in `lib/data/cmdb.ts` as an internal data source; there is deliberately no inventory page.

- [Incidents](docs/features/service-management/incidents.md)
- [Problems](docs/features/service-management/problems.md)
- [Changes](docs/features/service-management/changes.md)
- [Requests](docs/features/service-management/requests.md)
- [Service Catalog](docs/features/service-management/service-catalog.md)
- [Knowledge](docs/features/service-management/knowledge.md)

### Service Health

Business service health and availability against a 99.9 percent SLO, and alerts with a detail sheet (`?alert=`) and bulk acknowledge, create incident and close actions.

- [Service Health](docs/features/service-health/service-health.md)
- [Alerts](docs/features/service-health/alerts.md)

### Administration

- [Users & Groups](docs/features/administration/users-and-groups.md)
- [Settings](docs/features/administration/settings.md)

### Assistant and shell

AgentOps Assist is a docked panel with streamed reasoning, tool calls and one-click actions, a model picker and a library of agentic templates; AI insights appear on record pages. The shell adds a global command menu with server-built record search, quick create, notifications, breadcrumbs, live sidebar badges, loading skeletons on every list and record route, a collapsible sidebar and a theme customizer with six style presets. The assistant is a scripted engine in `lib/ai/assistant.ts`, so the UI runs without an API key and is the seam where your own agent API plugs in.

- [Assistant and shell](docs/features/assistant-and-shell.md)

## Mobile and device support

AgentOps is a responsive web app. The layout uses the Tailwind CSS 4 default breakpoints (`sm` 640, `md` 768, `lg` 1024, `xl` 1280 CSS px); below `md` the sidebar becomes a slide-in sheet (`useIsMobile` in `hooks/use-mobile.ts`), stat grids drop to two columns, and record pages stack. Data tables and the change calendar sit in `overflow-x-auto` containers, so on narrow screens they scroll sideways rather than squashing columns; sheets open full-width. The root layout sets `viewport-fit=cover`, declares a web app manifest (`public/manifest.webmanifest`) with icons under `public/icons/`, and sets `apple-mobile-web-app-capable`, so the app can be added to a home screen and runs standalone. Details, the Playwright device matrix and the safe-area rules are in [docs/development/mobile-and-devices.md](docs/development/mobile-and-devices.md).

### Device matrix

Viewport values are CSS px in portrait unless stated. Entries marked "derived" come from arithmetic on published resolutions rather than a published CSS viewport. Nothing in this table has been checked on physical hardware yet; every row is "not yet verified on hardware" and was exercised with emulated viewports only.

| Device | Viewport (w x h) | DPR | Notes |
| --- | --- | --- | --- |
| iPhone Duo, outer display, portrait | 382 x 618 (580 with tab bar expanded) | 3 (derived) | Narrowest current Apple width; the layout must hold at 382 |
| iPhone Duo, outer display, landscape | 594 x 406 (368) | 3 (derived) | Very short viewport; sticky headers matter |
| iPhone Duo, inner display, portrait | 669 x 902 (867) | 3 (derived) | Small-tablet band, between phones and iPad mini |
| iPhone Duo, inner display, landscape | 951 x 620 (585) | 3 (derived) | Crosses the `md` breakpoint: sidebar is docked |
| iPhone Duo, inner display, Split View | 385 x 609 (571) | 3 (derived) | Each of two side-by-side windows |
| iPhone 17e / 16e | 390 x 844 | 3 | |
| iPhone 17, 17 Pro, 18 Pro | 402 x 874 | 3 | |
| iPhone Air | 420 x 912 | 3 | |
| iPhone 17 Pro Max, 18 Pro Max | 440 x 956 | 3 | |
| iPad mini (A17 Pro / A20 Pro) | 744 x 1133 / 756 x 1158 | 2 | A20 Pro values derived |
| iPad (A16), iPad Pro 11, iPad Pro 13 | 820 x 1180, 834 x 1210, 1032 x 1376 | 2 | |
| Google Pixel 10 / 11 | 412 x 923 | 2.625 (derived) | Chromium |
| Samsung Galaxy S26 / S26 Ultra | 360 x 780 / 412 x 891 | 3 / 3.5 | Chromium |
| Samsung Galaxy Z Fold 7, outer / inner | 412 x 960 / 984 x 1092 | 2.625 (derived) / 2 | Chromium |
| Desktop | 1280 and up | 1 or 2 | Sidebar docked, four to six stat columns |

### iPhone Duo postures

The iPhone Duo (model A3447, announced 9 September 2026, released 23 October 2026, shipping iOS 27.1 and Safari 27.1) has a 5.4 inch outer display at 1398 x 2034 and a 7.6 inch inner display at 1878 x 2670, both 120 Hz. Safari reports a viewport width between 382 and 951 CSS px depending on posture and orientation, and the viewport resizes live when the device folds or unfolds, without a reload. AgentOps handles the transition the same way it handles a desktop window resize: media-query state comes from `matchMedia` listeners, nothing is computed from `100vw`, and the sidebar switches between sheet and docked at `md`. The Device Posture API and the Viewport Segments API (for laying out across the hinge) are behind off-by-default feature flags in Safari 27.1, so AgentOps does not depend on them and renders a single-column layout across the fold. Safe-area insets on the Duo are asymmetric (the controls move to the side of the outer display), so padding is applied on all four edges with `env(safe-area-inset-*)`. The exact inset values Safari reports on the Duo are not published and are not yet verified on hardware.

## Browser support

Evergreen Chrome, Edge, Firefox and Safari 17 or newer, plus iOS Safari, which is the set Next.js 16 and React 19 target. The app relies on `matchMedia`, `localStorage`, `structuredClone`, `Intl.RelativeTimeFormat`, OKLCH colours and `svh` viewport units; there are no polyfills for older browsers. JavaScript is required: the static export serves pre-rendered HTML, but every interaction (stores, review verdicts, the assistant, the readiness assessment) runs in the browser.

## Accessibility

- ESLint runs the full `jsx-a11y` recommended rule set on top of the Next.js rules (see `eslint.config.mjs`); only three rules are relaxed globally, for Base UI composition patterns, and three more inside `components/ui/**`.
- Every page is keyboard operable: a command menu (Cmd/Ctrl K), "G then key" chords for every major page, single-key actions in the review queue, and focus management from Base UI dialogs, sheets and menus. See [Keyboard shortcuts](#keyboard-shortcuts).
- Charts use Recharts' `accessibilityLayer`, the uptime strip and availability bar carry `role="img"` or `role="meter"` with descriptive labels, and the readiness domain heatmap renders screen-reader-only term labels.
- The categorical chart palette (`--chart-1` to `--chart-8`) is colour-blind safe and validated for contrast in light and dark mode; status badges use `*-text` tokens tuned for 4.5:1 on their tinted backgrounds (see [Theming](docs/development/theming.md)).
- `StatusDot` takes an accessible label; `prefers-color-scheme` is honoured by default and the theme can be switched with the D key.

## Privacy and data

- **No backend.** Pages are server components in `next start` mode and plain HTML in the static export; there is no API layer, database, login or session.
- **No telemetry.** No analytics, error reporting or usage beacons are built in.
- **One network call.** `lib/ai/openrouter.server.ts` fetches the public OpenRouter model list (`https://openrouter.ai/api/v1/models`) without a key. In server mode it runs server-side with a one-hour revalidation; in the static export it runs once at build time and the Model Catalog is labelled as a build snapshot. Fonts are self-hosted through `next/font`.
- **Browser storage.** Five `localStorage` keys (`agentops.readiness.v1`, `agentops:theme`, `agentops:assistant`, `agentops:ai-settings`, `theme`) and one cookie (`sidebar_state`). Everything else (review verdicts, created records, paused agents, session audit events) is in memory and resets on reload. Readiness share links put the whole assessment in the URL fragment, which browsers never send to a server. Full table in [Getting started](docs/getting-started.md#browser-storage).

## Architecture at a glance

```
lib/data/<feature>.ts   ->   app/(app)/.../page.tsx   ->   features/<module>/*.tsx   ->   components/*
(deterministic data)        (server, awaits data)         (client, store state)          (presentation)
```

- `app/(app)/layout.tsx` is the shell for every module: it computes sidebar counts and the command-menu search index on the server and renders the sidebar, header, lazy assistant panel and command menu.
- Pages are server components that import from `lib/data` and pass plain data to feature components. Feature components (`features/**`) hold state, read the URL through `useQueryParam` and mutate module-scoped session stores created with `createListStore`, so one action moves every table, stat card, badge and sheet that shows the record.
- `components/shared/` is the dialect every page speaks: `PageHeader` resolves title, icon and eyebrow from `config/nav.ts`, `StatGrid` renders the KPI row with deltas computed from the data, `sheet-frame` fixes sheet widths and button order, `StateBadge` maps every state to a tone.
- `lib/data/seed.ts` provides `NOW` (`2026-11-05T14:30:00Z`), `clock()` and `createRng(seed)`, so every render on the server and the client produces identical output and "2 hours ago" never drifts.
- `lib/readiness/` is the readiness engine (controls, frameworks, scoring, codec, persisted store); `lib/ai/` holds the scripted assistant, workflow agents and the OpenRouter normaliser.

Full description in [Architecture](docs/development/architecture.md) and [Conventions](docs/development/conventions.md).

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, React 19, Turbopack) |
| UI | shadcn/ui on Base UI primitives (`base-nova` preset), Tailwind CSS 4 |
| Tables | TanStack Table v9 (feature registry, tree-shaken) |
| Charts | Recharts 3 through shadcn `ChartContainer`, validated accessible palette (`--chart-1` to `--chart-8`) |
| AI UI | shadcn AI Elements (conversation, message, prompt input, tool, reasoning, suggestions) |
| Icons | Lucide |
| Theming | CSS variables in OKLCH, `next-themes` light, dark and system, theme customizer with six presets |
| Toasts | Sonner |
| Tooling | TypeScript 5, ESLint 9 with `jsx-a11y`, Prettier with the Tailwind plugin, Vitest 5 (29 files, 262 tests), pnpm |

## Getting started

Node 20 or newer and pnpm 9 or newer. No environment variables, database or API key.

```bash
git clone https://github.com/kevindargas/agentops.git
cd agentops
pnpm install
pnpm dev        # http://localhost:3000 (redirects to /dashboard)
```

The sample workspace is Acme Corp with eight deployed agents, 140 traces, 58 review items, 13 budgets, 140 audit events and a mid-maturity readiness assessment. The walkthrough, data model notes and browser storage table are in [Getting started](docs/getting-started.md).

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` | Turbopack dev server on port 3000 |
| `pnpm dev:warm` | Dev server plus background pre-compilation of every route |
| `pnpm warm` | Pre-compile routes against an already running dev server |
| `pnpm build` | Production build in server mode (`.next/`) |
| `pnpm start` | Serve the production build |
| `pnpm build:static` | Static export into `out/` (`STATIC_EXPORT=1`) |
| `pnpm preview:static` | Serve `out/` on port 4173 under `NEXT_PUBLIC_BASE_PATH` the way GitHub Pages does |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint 9: Next.js rules plus the full `jsx-a11y` recommended set |
| `pnpm test` | Vitest in jsdom, once |
| `pnpm test:watch` | Vitest in watch mode |
| `pnpm format` | Prettier on every TypeScript file |

## Deployment

**Vercel, Netlify, Node or a container.** `pnpm build && pnpm start` runs the app as a standard Next.js server; no environment variables are needed. The Model Catalog fetch runs as a server function with a one-hour cache.

**GitHub Pages or any static host.** `pnpm build:static` writes a static site to `out/`, one `index.html` per route (443 HTML files in the current build: the 37 pages, every sample record and the 404 page) plus `sitemap.xml` and `robots.txt`. Three build-time variables control it:

| Variable | Effect |
| --- | --- |
| `STATIC_EXPORT=1` | Switches `next build` to `output: "export"` with trailing slashes and unoptimised images |
| `NEXT_PUBLIC_BASE_PATH` | Sub-path the site is served from (`/agentops` for the demo) |
| `NEXT_PUBLIC_SITE_URL` | Public origin for canonical URLs, Open Graph, the sitemap and robots |

`.github/workflows/pages.yml` runs typecheck, lint and tests, builds with `NEXT_PUBLIC_BASE_PATH=/agentops` and `NEXT_PUBLIC_SITE_URL=https://kevindargas.github.io/agentops`, and publishes `out/` on every push to `main`. One-time setup: Settings > Pages > Source must be "GitHub Actions". What changes in export mode (client-side root redirect, build-time model catalog, no cookie read for the sidebar) is listed in [Deployment](docs/development/deployment.md).

The app ships without authentication. Treat it as an internal tool or put it behind your identity provider before exposing it.

## Documentation

- [Documentation index](docs/README.md): start here, reading paths for operators and developers
- [Getting started](docs/getting-started.md): prerequisites, scripts, first run, environment, browser storage
- [Operator checklist](docs/operator-checklist.md): daily, weekly, pre-release and quarterly checks with thresholds taken from the code
- [Feature guides](docs/README.md#feature-guides): one page per sidebar entry
- [Knowledge base](docs/knowledge-base/README.md): [glossary](docs/knowledge-base/glossary.md), [FAQ](docs/knowledge-base/faq.md), [troubleshooting](docs/knowledge-base/troubleshooting.md), concepts and runbooks
- Development: [architecture](docs/development/architecture.md), [conventions](docs/development/conventions.md), [adding a module](docs/development/adding-a-module.md), [theming](docs/development/theming.md), [testing](docs/development/testing.md), [wiring real data](docs/development/wiring-real-data.md), [deployment](docs/development/deployment.md), [mobile and devices](docs/development/mobile-and-devices.md)
- [Screenshots](docs/screenshots/): the images used on this page

## Wiring real data

Every page reads from `lib/data`, and every module exports the types it needs. Replace a module with an API client that returns the same types and the UI keeps working. The pattern:

1. Keep `lib/types.ts` and the per-module types as the contract; change a type first and let the compiler show every consumer.
2. Server pages `await` data, so `import { deployedAgents } from "@/lib/data"` becomes `await client.agents.list()`.
3. Mutations go through `createListStore` instances; replace the body of each `patch`, `add` and `remove` call site with a server action or fetch and keep the optimistic update and the toast.
4. Stat-card deltas come from `lib/data/metrics.ts`; sidebar badges from `getNavCounts()`; the frozen clock from `clock()` in `lib/data/seed.ts`.
5. Write every mutation to the audit log through `auditStore.append`.

Trace spans map onto OpenTelemetry GenAI attributes (`gen_ai.request.model`, `gen_ai.usage.input_tokens` and so on), so a LangSmith-style or OTel exporter is the natural source. The module-by-module table of types, getters and stores is in [Wiring real data](docs/development/wiring-real-data.md).

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Cmd/Ctrl + K | Command menu (pages, records, actions, theme) |
| Cmd/Ctrl + J | AgentOps Assist panel |
| Cmd/Ctrl + B | Toggle sidebar |
| Cmd/Ctrl + , | Settings |
| C | Quick create (incident, change, problem and article open their create sheet; service request goes to the catalog) |
| D | Toggle dark mode |
| G then a letter | Jump: D overview, W my work, A approvals, N analytics, O fleet, R review queue, P prompts, L playground, T tools, X automations, G guardrails, E evals, Y readiness, I incidents, C changes, Q requests, K knowledge, H service health, S settings |

Single keys stand down while you type, inside dialogs, sheets, menus, the command palette and the assistant panel, and when a page has claimed the key (the Review Queue uses A, F, C, S, 1 to 5, Enter and Esc). Chord letters are unique; `config/nav.test.ts` enforces it.

## FAQ

**What is an AI agent operations console?**
A single place to run deployed LLM agents as production services: see every run (traces and spans), review sampled answers, watch for drift, test changes with experiments and evals, gate releases, roll out with canaries, enforce guardrails, track spend and prove control coverage. AgentOps is a UI template for exactly that, with the service-management workflows (incidents, changes, alerts) agents depend on in the same shell.

**Does AgentOps need an API key or a backend?**
No. Every page renders deterministic sample data; the assistant is a scripted engine; the readiness assessment lives in `localStorage`. The only network call is the public, keyless OpenRouter model list, and the app degrades to an empty catalog without it.

**Can I use it with LangGraph, LangChain, the OpenAI Agents SDK or MCP servers?**
Yes, as the front end. The agent and trace types are shaped like what an OpenTelemetry GenAI or LangSmith-style exporter produces, the tools page models MCP servers with integrity data and a per-agent permission matrix, and `lib/data` is the seam where your exporter, eval service or gateway plugs in. There are no vendor SDKs in the template.

**How is AgentOps different from LangSmith, Langfuse, Arize Phoenix or Helicone?**
Those are hosted or self-hosted observability backends that ingest and store traces. AgentOps is a UI template with deterministic sample data and no storage. It is meant to be wired to one of those backends, to your own exporters, or to an internal API, and to be edited freely because every component is in your codebase.

**Does it work on mobile?**
Yes. The layout is responsive from 382 CSS px (iPhone Duo outer display) to desktop, the sidebar becomes a sheet below 768 px, tables scroll sideways, and the app can be installed to a home screen through its web manifest. See [Mobile and device support](#mobile-and-device-support); device claims are from emulation and not yet verified on hardware.

**Is it free? What is the license?**
Yes. MIT. Use it in commercial products, rebrand it, remove the attribution from the UI; keep the license notice in the source.

**How do I rebrand it?**
Change `config/site.ts` (name, tagline, description, workspace, keywords, author), replace `public/favicon.svg`, `app/favicon.ico` and the icons under `public/icons/`, and adjust the `:root` and `.dark` tokens in `app/globals.css`. The theme customizer presets live in `lib/theme-presets.ts`. See [Theming](docs/development/theming.md).

**Why does the data never change, and why do my edits disappear on reload?**
Every module seeds its own pseudo-random generator and reads time through a frozen clock so server and client render identically. Edits go to in-memory session stores and are confirmed with a toast; a reload returns to the seed. That is intentional for a template; the stores are the call sites you replace with API writes.

**What does the readiness assessment measure?**
86 controls across six domains (Visibility, Quality, Drift, Safety, Cost & Performance, Governance), each with a status, owner, evidence and framework references to OWASP, NIST, the EU AI Act, OpenTelemetry GenAI conventions and ISO/IEC 42001. Scores, maturity level, gaps and blockers are computed in `lib/readiness/scoring.ts`; results export as JSON, CSV, Markdown or a share link.

**Can I deploy it to GitHub Pages or another static host?**
Yes. `pnpm build:static` produces a fully static site; the live demo is that export. Record pages are prerendered for every sample record; records created during a session have no page in the export.

**Is there authentication or multi-tenancy?**
No. There is no login, role model or middleware. Put it behind your identity provider before exposing it beyond a trusted network.

**Where do I start reading the code?**
`config/nav.ts` for the page list, `app/(app)/layout.tsx` for the shell, one page such as `app/(app)/agentops/traces/page.tsx` for the server-to-client flow, `features/agentops/stores.ts` for the store pattern, and [Conventions](docs/development/conventions.md) for the rules.

## Roadmap and ideas

- A reference adapter for an OpenTelemetry GenAI collector so `lib/data/agentops.ts` can be swapped for a real trace source in one step.
- Example wiring for a Langfuse or LangSmith backend behind the same types.
- Optional authentication middleware example (OIDC) for self-hosted deployments.
- Viewport Segments support for two-column layouts across the iPhone Duo hinge once the API ships unflagged.
- More readiness framework mappings and an importer for custom control sets.

Ideas and requests go through [GitHub issues](https://github.com/kevindargas/agentops/issues).

## Contributing

```bash
pnpm typecheck && pnpm lint && pnpm test
pnpm format
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [Conventions](docs/development/conventions.md) first: Base UI not Radix, `render` prop not `asChild`, TanStack v9 feature registry and `sortFn`, `clock()` and `timeAgo` for every timestamp, `stateTone` and chart tokens for every colour, `PageHeader nav=` and `StatGrid` on every page, `createListStore` for every client-mutable list, truthful toasts and confirmed destructive actions, deep links that are read, `ModelParams` edited only through `ParamEditor`, stable readiness control ids, and an audit event for every mutation. Add tests next to the code as `*.test.ts(x)`; the suite is 29 files and 262 tests. Security reports: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Copyright Kevin Dargas.
