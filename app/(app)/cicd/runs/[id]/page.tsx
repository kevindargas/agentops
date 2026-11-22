import { Suspense } from "react"
import type { Metadata } from "next"

import { RunRecord } from "@/features/cicd/runs/run-record"
import { RunRecordSkeleton } from "@/features/cicd/runs/skeletons"
import {
  getPipeline,
  getPipelineRun,
  pipelineRuns,
  reservedRunIds,
} from "@/lib/data/cicd"

/**
 * Every seeded run is prerendered so the static export has a page per id.
 * The ids the client engine hands out next are prerendered too (with no
 * seeded record), so a run started in this session opens here from the client
 * run store instead of landing on the 404 page.
 */
export const dynamicParams = false

export function generateStaticParams() {
  return [...pipelineRuns.map((run) => run.id), ...reservedRunIds()].map(
    (id) => ({ id })
  )
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const run = getPipelineRun(id)
  if (!run) return { title: id }
  return {
    title: `${getPipeline(run.pipelineId)?.name ?? "Run"} #${run.number} · ${run.id}`,
  }
}

/**
 * Seeded runs render from the data module on the server; the record then
 * follows the client run store, where the engine keeps advancing in-flight
 * runs. Session runs have no `initial` and resolve from the store alone; the
 * record shows the not-found state when neither has the id.
 */
export default async function RunPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <Suspense fallback={<RunRecordSkeleton />}>
      <RunRecord key={id} id={id} initial={getPipelineRun(id)} />
    </Suspense>
  )
}
