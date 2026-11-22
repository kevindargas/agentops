import { Suspense } from "react"
import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { PipelinesView } from "@/features/cicd/pipelines/pipelines-view"
import { PipelinesSkeleton } from "@/features/cicd/pipelines/skeletons"

export const metadata: Metadata = { title: "Pipelines" }

/**
 * Static shell. Query params are read on the client inside the Suspense
 * boundary, so this page never touches `searchParams` and can be exported
 * statically.
 */
export default function PipelinesPage() {
  return (
    <>
      <PageHeader
        nav="/cicd/pipelines"
        description="Build, test, eval and deploy pipelines for each repository, with their triggers, stage graph and recent health. Run one by hand, pause it or open its definition."
      />
      <Suspense fallback={<PipelinesSkeleton />}>
        <PipelinesView />
      </Suspense>
    </>
  )
}
