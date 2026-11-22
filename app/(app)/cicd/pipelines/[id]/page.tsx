import { Suspense } from "react"
import type { Metadata } from "next"

import { PipelineRecord } from "@/features/cicd/pipelines/pipeline-record"
import { reservedPipelineIds } from "@/features/cicd/pipelines/reserved"
import { PipelineRecordSkeleton } from "@/features/cicd/pipelines/skeletons"
import { getPipeline, getRepository, pipelines } from "@/lib/data/cicd"

/**
 * Every sample record is prerendered at build time so the static export has a
 * page per id; anything else is a 404. The server build gets the same list.
 * A few reserved ids are prerendered too: a pipeline created in a session
 * takes the next free one and its page resolves it from the client store.
 */
export const dynamicParams = false

export function generateStaticParams() {
  return [
    ...pipelines.map((pipeline) => ({ id: pipeline.id })),
    ...reservedPipelineIds().map((id) => ({ id })),
  ]
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const pipeline = getPipeline(id)
  if (!pipeline) return { title: "Pipeline" }
  return {
    title: `${pipeline.name} · ${getRepository(pipeline.repoId)?.fullName ?? "Pipeline"}`,
  }
}

/**
 * The record reads the client pipeline store (a pipeline paused or edited in
 * this session shows its new state) and falls back to the seeded record for
 * the first server render.
 */
export default async function PipelinePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <Suspense fallback={<PipelineRecordSkeleton />}>
      <PipelineRecord key={id} id={id} initial={getPipeline(id)} />
    </Suspense>
  )
}
