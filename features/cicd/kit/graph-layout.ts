import type { JobKind, JobStatus, Pipeline, PipelineRun } from "@/lib/data/cicd"

/* -------------------------------------------------------------------------- */
/* Input model                                                                 */
/* -------------------------------------------------------------------------- */

/** A job as the graph draws it; built from a definition or from a run. */
export interface GraphJob {
  id: string
  name: string
  kind: JobKind
  stageId: string
  /** Ids of jobs in this graph that must finish first. */
  needs: string[]
  /** Absent on a pipeline definition. */
  status?: JobStatus
  /** Actual seconds when done, expected otherwise. */
  durationSec: number
  /** Seconds of work so far (running jobs). */
  elapsedSec?: number
  manual: boolean
  allowFailure: boolean
  /** Matrix instance value on a run job, e.g. "3.12". */
  matrixValue?: string
  /** Matrix values on a definition job; one node stands for all of them. */
  matrixValues?: string[]
  environmentId?: string
  runnerLabel?: string
  /** Carried over from an earlier attempt by a failed-only rerun. */
  reused?: boolean
  /** Gate progress: approvals given and required. */
  approvals?: { given: number; required: number }
}

export interface GraphStage {
  id: string
  name: string
  /** Absent on a pipeline definition. */
  status?: JobStatus
  jobs: GraphJob[]
}

/** Graph input for a pipeline DEFINITION: no statuses, typical durations. */
export function stagesFromPipeline(pipeline: Pipeline): GraphStage[] {
  return pipeline.stages.map((stage) => ({
    id: stage.id,
    name: stage.name,
    jobs: stage.jobs.map((job) => ({
      id: job.id,
      name: job.name,
      kind: job.kind,
      stageId: stage.id,
      needs: job.needs,
      durationSec: job.typicalSec,
      manual: Boolean(job.manual),
      allowFailure: Boolean(job.allowFailure),
      matrixValues: job.matrix?.values,
      environmentId: job.environmentId,
      runnerLabel: job.runsOn,
    })),
  }))
}

/** Graph input for a RUN: statuses, durations, matrix instances expanded. */
export function stagesFromRun(run: PipelineRun): GraphStage[] {
  return run.stages.map((stage) => ({
    id: stage.id,
    name: stage.name,
    status: stage.status,
    jobs: stage.jobs.map((job) => ({
      id: job.id,
      name: job.name,
      kind: job.kind,
      stageId: stage.id,
      needs: job.needs,
      status: job.status,
      durationSec: job.durationSec,
      elapsedSec: job.elapsedSec,
      manual: job.manual,
      allowFailure: job.allowFailure,
      matrixValue: job.matrixValue,
      environmentId: job.environmentId,
      runnerLabel: job.runnerLabel,
      reused: Boolean(job.reusedFromRunId),
      approvals: job.manual
        ? {
            given: job.approvals.filter((a) => a.status === "Approved").length,
            required: job.requiredApprovals,
          }
        : undefined,
    })),
  }))
}

/* -------------------------------------------------------------------------- */
/* Layout                                                                      */
/* -------------------------------------------------------------------------- */

export interface GraphMetrics {
  nodeW: number
  nodeH: number
  /** Horizontal gap between job columns inside one stage. */
  layerGap: number
  /** Horizontal padding inside a stage panel. */
  stagePadX: number
  /** Gap between stage panels. */
  stageGap: number
  rowGap: number
  /** Height of the stage header above the first row. */
  headerH: number
  padBottom: number
}

export const graphMetrics: Record<"full" | "compact", GraphMetrics> = {
  full: {
    nodeW: 212,
    nodeH: 46,
    layerGap: 44,
    stagePadX: 12,
    stageGap: 24,
    rowGap: 12,
    headerH: 34,
    padBottom: 12,
  },
  compact: {
    nodeW: 160,
    nodeH: 30,
    layerGap: 30,
    stagePadX: 8,
    stageGap: 16,
    rowGap: 8,
    headerH: 28,
    padBottom: 8,
  },
}

export interface PlacedNode {
  job: GraphJob
  /** Global column index, left to right. */
  col: number
  row: number
  x: number
  y: number
}

export interface PlacedEdge {
  id: string
  from: string
  to: string
  /** SVG path data. */
  d: string
}

export interface PlacedStage {
  stage: GraphStage
  x: number
  width: number
}

export interface GraphLayout {
  nodes: PlacedNode[]
  edges: PlacedEdge[]
  stages: PlacedStage[]
  width: number
  height: number
  /** Node ids per column, top to bottom; used for keyboard navigation. */
  columns: string[][]
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** Smooth left-to-right connector between two points. */
function curve(x1: number, y1: number, x2: number, y2: number) {
  if (Math.abs(y1 - y2) < 0.5) return `L${r1(x2)} ${r1(y2)}`
  const k = (x2 - x1) / 2
  return `C${r1(x1 + k)} ${r1(y1)} ${r1(x2 - k)} ${r1(y2)} ${r1(x2)} ${r1(y2)}`
}

/**
 * Place stages as panels left to right, jobs in columns inside them, and route
 * one connector per `needs` edge.
 *
 * - A stage gets one column per dependency depth inside it, so `build → scan →
 *   publish` in a single stage reads left to right instead of stacking.
 * - Rows share one grid across the graph. A job sits on the median row of the
 *   jobs it needs when that row is free, which keeps chains straight.
 * - A connector that skips columns travels along a free row or in the gutter
 *   between rows, so it never passes through a node.
 */
export function layoutGraph(
  stages: GraphStage[],
  m: GraphMetrics
): GraphLayout {
  const known = new Set(stages.flatMap((s) => s.jobs.map((j) => j.id)))
  const jobById = new Map(stages.flatMap((s) => s.jobs.map((j) => [j.id, j])))

  // 1. Columns: per stage, layer jobs by intra-stage dependency depth.
  const colOf = new Map<string, number>()
  const colX: number[] = []
  const columns: string[][] = []
  const placedStages: PlacedStage[] = []
  let x = 0
  stages.forEach((stage, si) => {
    const inStage = new Set(stage.jobs.map((j) => j.id))
    const depth = new Map<string, number>()
    const depthOf = (id: string, guard = 0): number => {
      const cached = depth.get(id)
      if (cached !== undefined) return cached
      const job = jobById.get(id)
      const local = (job?.needs ?? []).filter((n) => inStage.has(n))
      const d =
        guard > 32 || !local.length
          ? 0
          : 1 + Math.max(...local.map((n) => depthOf(n, guard + 1)))
      depth.set(id, d)
      return d
    }
    stage.jobs.forEach((j) => depthOf(j.id))
    const layers = Math.max(0, ...stage.jobs.map((j) => depth.get(j.id) ?? 0))
    if (si > 0) x += m.stageGap
    const stageX = x
    x += m.stagePadX
    for (let layer = 0; layer <= layers; layer++) {
      if (layer > 0) x += m.layerGap
      const col = colX.length
      colX.push(x)
      columns.push([])
      for (const j of stage.jobs) {
        if ((depth.get(j.id) ?? 0) === layer) {
          colOf.set(j.id, col)
          columns[col].push(j.id)
        }
      }
      x += m.nodeW
    }
    x += m.stagePadX
    placedStages.push({ stage, x: stageX, width: x - stageX })
  })
  const width = x

  // 2. Rows: median row of the needs, nearest free slot.
  const rowOf = new Map<string, number>()
  const occupied: Set<number>[] = columns.map(() => new Set())
  columns.forEach((ids, col) => {
    const wanted = ids.map((id, index) => {
      const rows = (jobById.get(id)?.needs ?? [])
        .map((n) => rowOf.get(n))
        .filter((r): r is number => r !== undefined)
        .sort((a, b) => a - b)
      if (!rows.length) return { id, pref: index, index }
      const mid = (rows[(rows.length - 1) >> 1] + rows[rows.length >> 1]) / 2
      return { id, pref: Math.floor(mid + 0.49), index }
    })
    wanted.sort((a, b) => a.pref - b.pref || a.index - b.index)
    for (const w of wanted) {
      let row = w.pref
      for (let step = 1; occupied[col].has(row); step++) {
        const down = w.pref + step
        const up = w.pref - step
        if (!occupied[col].has(down)) row = down
        else if (up >= 0 && !occupied[col].has(up)) row = up
      }
      occupied[col].add(row)
      rowOf.set(w.id, row)
    }
    // Keep reading order stable for keyboard navigation.
    ids.sort((a, b) => (rowOf.get(a) ?? 0) - (rowOf.get(b) ?? 0))
  })
  const usedRows = [...rowOf.values()]
  const minRow = usedRows.length ? Math.min(...usedRows) : 0
  if (minRow > 0) {
    for (const [id, row] of rowOf) rowOf.set(id, row - minRow)
    occupied.forEach((set, i) => {
      occupied[i] = new Set([...set].map((r) => r - minRow))
    })
  }
  const rowCount = usedRows.length ? Math.max(...usedRows) - minRow + 1 : 1

  const rowTop = (row: number) => m.headerH + row * (m.nodeH + m.rowGap)
  const rowMid = (row: number) => rowTop(row) + m.nodeH / 2
  const rowsBottom = rowTop(rowCount - 1) + m.nodeH
  const height = rowsBottom + m.padBottom

  const nodes: PlacedNode[] = []
  for (const stage of stages) {
    for (const job of stage.jobs) {
      const col = colOf.get(job.id) ?? 0
      const row = rowOf.get(job.id) ?? 0
      nodes.push({ job, col, row, x: colX[col], y: rowTop(row) })
    }
  }

  // 3. Connectors.
  const edges: PlacedEdge[] = []
  for (const node of nodes) {
    for (const need of node.job.needs) {
      if (!known.has(need)) continue
      const c1 = colOf.get(need) ?? 0
      const c2 = node.col
      if (c1 >= c2) continue
      const x1 = colX[c1] + m.nodeW
      const y1 = rowMid(rowOf.get(need) ?? 0)
      const x2 = colX[c2]
      const y2 = rowMid(node.row)
      let d = `M${r1(x1)} ${r1(y1)}`
      if (c2 - c1 === 1) {
        d += curve(x1, y1, x2, y2)
      } else {
        // Lanes that cross the skipped columns without touching a node.
        const lanes: { y: number; cost: number }[] = []
        for (let row = 0; row < rowCount; row++) {
          let free = true
          for (let c = c1 + 1; c < c2; c++) {
            if (occupied[c].has(row)) free = false
          }
          if (free) lanes.push({ y: rowMid(row), cost: 0 })
          const gutter =
            row < rowCount - 1
              ? rowTop(row) + m.nodeH + m.rowGap / 2
              : rowsBottom + m.padBottom / 2
          lanes.push({ y: gutter, cost: m.rowGap })
        }
        const best = lanes.reduce((a, b) =>
          Math.abs(b.y - y1) + Math.abs(b.y - y2) + b.cost <
          Math.abs(a.y - y1) + Math.abs(a.y - y2) + a.cost
            ? b
            : a
        )
        const enter = colX[c1 + 1]
        const leave = colX[c2 - 1] + m.nodeW
        d += curve(x1, y1, enter, best.y)
        d += `L${r1(leave)} ${r1(best.y)}`
        d += curve(leave, best.y, x2, y2)
      }
      edges.push({
        id: `${need}->${node.job.id}`,
        from: need,
        to: node.job.id,
        d,
      })
    }
  }

  return { nodes, edges, stages: placedStages, width, height, columns }
}

/** Every job upstream and downstream of `id`, including `id` itself. */
export function relatedJobs(edges: PlacedEdge[], id: string): Set<string> {
  const out = new Set<string>([id])
  const walk = (start: string, key: "from" | "to", other: "from" | "to") => {
    const stack = [start]
    while (stack.length) {
      const current = stack.pop()!
      for (const e of edges) {
        if (e[key] === current && !out.has(e[other])) {
          out.add(e[other])
          stack.push(e[other])
        }
      }
    }
  }
  walk(id, "to", "from") // upstream
  walk(id, "from", "to") // downstream
  return out
}
