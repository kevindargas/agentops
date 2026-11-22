import { Suspense } from "react"
import type { Metadata } from "next"

import { PageHeader } from "@/components/shared/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { OverviewSkeleton } from "@/features/cicd/overview/overview-skeleton"
import { OverviewView } from "@/features/cicd/overview/overview-view"
import { PeriodToggle } from "@/features/cicd/overview/period-toggle"

export const metadata: Metadata = { title: "CI/CD Overview" }

/**
 * Static shell. Query params (`?period=`, `?approve=`) are read on the client
 * inside the Suspense boundaries, so this page never touches `searchParams`
 * and can be exported statically.
 */
export default function CicdOverviewPage() {
  return (
    <>
      <PageHeader
        nav="/cicd"
        description="Are we shipping, is anything stuck or broken, and where is the time going: delivery health for every agent and service repository."
        actions={
          <Suspense fallback={<Skeleton className="h-7 w-28" />}>
            <PeriodToggle />
          </Suspense>
        }
      />
      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewView />
      </Suspense>
    </>
  )
}
