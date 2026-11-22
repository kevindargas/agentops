import { TableSkeleton } from "@/components/shared/skeletons"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * Loading state of /cicd/artifacts in the page's own frame: five stat cards,
 * the runtime exposure tiles, then the table. Used as the route's Suspense
 * fallback and held until the registry store has hydrated.
 */
export function ArtifactsSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i} size="sm" className="gap-3">
            <CardHeader className="gap-1.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-8 w-16" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-3 w-32 max-w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-96 max-w-full" />
        </CardHeader>
        <CardContent className="@container/exposure">
          <div className="grid grid-cols-2 gap-2.5 @xl/exposure:grid-cols-4 @4xl/exposure:grid-cols-7">
            {Array.from({ length: 7 }).map((_, i) => (
              <div
                key={i}
                className="flex flex-col gap-2.5 rounded-lg border p-3"
              >
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-1.5 w-full rounded-full" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <TableSkeleton rows={8} columns={6} />
    </div>
  )
}
