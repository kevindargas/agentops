import { collectRoutes } from "../scripts/warm-routes.mjs"

/**
 * Routes the responsive audit visits. Static routes come from the file
 * system through `scripts/warm-routes.mjs`, so a new page is audited the
 * moment it has a `page.tsx`. Record routes use one real sample id per
 * record type and the deep links exercise tab and sheet query params.
 */
export const RECORD_ROUTES = [
  "/agentops/agents/agt-support-triage",
  "/agentops/traces/tr_3f0000",
  "/agentops/prompts/prm-support-system",
  "/agentops/evals/ev-2100",
  "/agentops/deployments/rel-1033",
  "/cicd/pipelines/pl-support-triage-ci",
  "/cicd/runs/run-48485",
  "/itsm/incidents/INC0010078",
  "/itsm/problems/PRB0040002",
  "/itsm/changes/CHG0031105",
  "/itsm/requests/REQ0020335",
  "/itsm/knowledge/KB0010231",
]

export const DEEP_LINKS = [
  "/agentops/guardrails?tab=violations",
  "/agentops/costs?tab=budgets&budget=bud-004",
  "/agentops/reviews",
  "/cicd/runs/run-48494?tab=logs",
  "/cicd/environments?tab=approvals",
  "/cicd/controls?tab=freezes",
]

/** Representative subset for `coverage: "smoke"` projects. */
export const SMOKE_ROUTES = [
  "/dashboard",
  "/agentops",
  "/agentops/traces",
  "/agentops/traces/tr_3f0000",
  "/agentops/reviews",
  "/agentops/readiness",
  "/agentops/costs?tab=budgets&budget=bud-004",
  "/cicd",
  "/cicd/runs/run-48485",
  "/itsm/incidents",
  "/itsm/incidents/INC0010078",
  "/itsm/changes/calendar",
]

export function auditRoutes(appDir = "app/(app)"): string[] {
  const { staticRoutes } = collectRoutes(appDir)
  return Array.from(new Set([...staticRoutes, ...RECORD_ROUTES, ...DEEP_LINKS]))
}

/** File-safe name for a route: "/agentops/costs?tab=budgets" -> "agentops-costs-tab-budgets". */
export function routeSlug(route: string) {
  return (
    route
      .replace(/^\//, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "root"
  )
}

/**
 * Joins the base URL and a route without losing the base path. `new URL`
 * would drop `/agentops` from `http://localhost:4173/agentops` when the
 * route starts with a slash, so the join is done by hand.
 */
export function routeUrl(baseURL: string, route: string) {
  return baseURL.replace(/\/$/, "") + route
}
