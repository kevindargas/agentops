import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

interface RawEntry {
  project: string
  route: string
  viewport: { width: number; height: number }
  tapTargets: Array<Record<string, unknown> & { inTable: boolean }>
  clipped: Array<Record<string, unknown>>
  externalFailures: string[]
}

/**
 * Merges the per-test findings written by `responsive.spec.ts` into
 * `e2e/report/tap-targets.json` (soft tap-target report), `clipped.json`
 * (elements cut off by an overflow-hidden ancestor) and `summary.json`.
 */
export default function globalTeardown() {
  const reportDir = join(process.cwd(), "e2e/report")
  const rawDir = join(reportDir, "raw")
  if (!existsSync(rawDir)) return
  mkdirSync(reportDir, { recursive: true })

  const entries: RawEntry[] = readdirSync(rawDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(rawDir, f), "utf8")))
    .sort((a, b) =>
      `${a.project}${a.route}`.localeCompare(`${b.project}${b.route}`)
    )

  const tapTargets = entries
    .filter((e) => e.tapTargets.length > 0)
    .map((e) => ({
      project: e.project,
      route: e.route,
      viewport: e.viewport,
      outsideTables: e.tapTargets.filter((t) => !t.inTable),
      insideTables: e.tapTargets.filter((t) => t.inTable),
    }))

  const clipped = entries
    .filter((e) => e.clipped.length > 0)
    .map((e) => ({ project: e.project, route: e.route, clipped: e.clipped }))

  const externalFailures = entries
    .filter((e) => e.externalFailures.length > 0)
    .map((e) => ({
      project: e.project,
      route: e.route,
      failures: e.externalFailures,
    }))

  const byProject: Record<string, { routes: number; smallTargets: number }> = {}
  for (const e of entries) {
    const p = (byProject[e.project] ??= { routes: 0, smallTargets: 0 })
    p.routes += 1
    p.smallTargets += e.tapTargets.filter((t) => !t.inTable).length
  }

  writeFileSync(
    join(reportDir, "tap-targets.json"),
    JSON.stringify({ minimum: 40, pages: tapTargets }, null, 2)
  )
  writeFileSync(
    join(reportDir, "clipped.json"),
    JSON.stringify(clipped, null, 2)
  )
  writeFileSync(
    join(reportDir, "summary.json"),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        pagesAudited: entries.length,
        byProject,
        externalFailures,
      },
      null,
      2
    )
  )
}
