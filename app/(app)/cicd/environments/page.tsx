import { Suspense } from "react"
import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { EnvironmentsView } from "@/features/cicd/environments/environments-view"
import { EnvironmentsSkeleton } from "@/features/cicd/environments/skeleton"

export const metadata: Metadata = { title: "Environments" }

/**
 * Static shell. Query params are read on the client inside the Suspense
 * boundary, so this page never touches `searchParams` and can be exported
 * statically.
 */
export default function EnvironmentsPage() {
  return (
    <>
      <PageHeader
        nav="/cicd/environments"
        description="What is running where. Promote along each lane, approve or roll back deployments, and lock an environment while you investigate."
      />
      <Suspense fallback={<EnvironmentsSkeleton />}>
        <EnvironmentsView />
      </Suspense>
    </>
  )
}
