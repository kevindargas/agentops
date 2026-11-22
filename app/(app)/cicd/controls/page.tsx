import { Suspense } from "react"
import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { ControlsSkeleton } from "@/features/cicd/controls/controls-skeleton"
import { ControlsView } from "@/features/cicd/controls/controls-view"

export const metadata: Metadata = { title: "Controls" }

/**
 * Static shell. Query params are read on the client inside the Suspense
 * boundary, so this page never touches `searchParams` and can be exported
 * statically.
 */
export default function ControlsPage() {
  return (
    <>
      <PageHeader
        nav="/cicd/controls"
        description="The rules delivery runs under: policy gates and where they are enforced, secrets and variables, freeze windows and branch protection."
      />
      <Suspense fallback={<ControlsSkeleton />}>
        <ControlsView />
      </Suspense>
    </>
  )
}
