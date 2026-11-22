import { Suspense } from "react"
import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { TestsSkeleton } from "@/features/cicd/tests/tests-skeleton"
import { TestsView } from "@/features/cicd/tests/tests-view"

export const metadata: Metadata = { title: "Test Insights" }

/**
 * Static shell. Query params are read on the client inside the Suspense
 * boundary, so this page never touches `searchParams` and can be exported
 * statically.
 */
export default function TestInsightsPage() {
  return (
    <>
      <PageHeader
        nav="/cicd/tests"
        description="Which tests are flaky, which are slow and whether coverage holds its threshold, read from the test results of every run."
      />
      <Suspense fallback={<TestsSkeleton />}>
        <TestsView />
      </Suspense>
    </>
  )
}
