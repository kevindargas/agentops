import { Suspense } from "react"
import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { ArtifactsSkeleton } from "@/features/cicd/artifacts/artifacts-skeleton"
import { ArtifactsView } from "@/features/cicd/artifacts/artifacts-view"

export const metadata: Metadata = { title: "Artifacts" }

/**
 * Static shell. Query params are read on the client inside the Suspense
 * boundary, so this page never touches `searchParams` and can be exported
 * statically.
 */
export default function ArtifactsPage() {
  return (
    <>
      <PageHeader
        nav="/cicd/artifacts"
        description="Images and packages the pipelines publish, with signature, build provenance, SBOM and vulnerability findings, and where each one is deployed."
      />
      <Suspense fallback={<ArtifactsSkeleton />}>
        <ArtifactsView />
      </Suspense>
    </>
  )
}
