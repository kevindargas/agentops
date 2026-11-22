import { TableSkeleton } from "@/components/shared/skeletons"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * Loading state of /cicd/tests in the page's own frame: five stat cards, the
 * tab strip, the retry-burden card and the flaky-test table.
 */
export function TestsSkeleton() {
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
      <Skeleton className="h-8 w-72 max-w-full rounded-lg" />
      <Card>
        <CardHeader>
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-3 w-96 max-w-full" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-3 w-full rounded-full" />
          <Skeleton className="h-3 w-2/3" />
        </CardContent>
      </Card>
      <TableSkeleton rows={8} columns={6} />
    </div>
  )
}
