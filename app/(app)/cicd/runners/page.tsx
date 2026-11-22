import { Suspense } from "react"
import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { RunnersSkeleton } from "@/features/cicd/runners/runners-skeleton"
import { RunnersView } from "@/features/cicd/runners/runners-view"

export const metadata: Metadata = { title: "Runners" }

/**
 * Static shell. Query params are read on the client inside the Suspense
 * boundary, so this page never touches `searchParams` and can be exported
 * statically.
 */
export default function RunnersPage() {
  return (
    <>
      <PageHeader
        nav="/cicd/runners"
        description="Runner pools and the machines in them: live capacity, queue time, utilization through the week and what the build minutes cost."
      />
      <Suspense fallback={<RunnersSkeleton />}>
        <RunnersView />
      </Suspense>
    </>
  )
}
