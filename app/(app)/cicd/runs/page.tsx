import { Suspense } from "react"
import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { RunPipelineMenu } from "@/features/cicd/pipelines/run-pipeline-menu"
import { RunsView } from "@/features/cicd/runs/runs-view"
import { RunsListSkeleton } from "@/features/cicd/runs/skeletons"

export const metadata: Metadata = { title: "Runs" }

/**
 * Static shell. Query params are read on the client inside the Suspense
 * boundary, so this page never touches `searchParams` and can be exported
 * statically.
 */
export default function RunsPage() {
  return (
    <>
      <PageHeader
        nav="/cicd/runs"
        description="Every pipeline run, newest first. Follow the ones in flight, open a failure to its failing step and log line, and approve the gates that are waiting."
        actions={<RunPipelineMenu />}
      />
      <Suspense fallback={<RunsListSkeleton />}>
        <RunsView />
      </Suspense>
    </>
  )
}
