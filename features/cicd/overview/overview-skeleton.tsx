import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

function CardShell({ rows, className }: { rows: number; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-56 max-w-full" />
      </CardHeader>
      <CardContent className="space-y-4">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-4 shrink-0 rounded-full" />
            <Skeleton
              className="h-3.5 flex-1"
              style={{ maxWidth: `${48 + ((i * 17) % 40)}%` }}
            />
            <Skeleton className="ml-auto h-3.5 w-14 shrink-0" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/**
 * Loading state of the CI/CD overview. Mirrors the page: four DORA tiles,
 * the in-flight and attention cards, then the chart row. Pass `header` when
 * the route's `loading.tsx` renders it without the page header.
 */
export function OverviewSkeleton({ header = false }: { header?: boolean }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="flex animate-in flex-col gap-6 duration-300 fade-in-0 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading</span>
      {header && (
        <div className="flex flex-col gap-3 border-b border-border/70 pb-5 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <Skeleton className="h-7 w-28" />
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} size="sm" className="gap-3">
            <div className="flex flex-col gap-2 px-(--card-spacing)">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-4.5 w-12 rounded-full" />
              </div>
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-1.5 w-full rounded-full" />
              <Skeleton className="h-2.5 w-full" />
            </div>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <CardShell rows={6} />
        <CardShell rows={6} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </CardHeader>
          <CardContent>
            <div className="flex h-60 items-end gap-2" aria-hidden>
              {[55, 72, 40, 86, 64, 48, 78, 60, 70, 44, 66, 52, 80, 58].map(
                (h, i) => (
                  <Skeleton
                    key={i}
                    className="flex-1 rounded-sm"
                    style={{ height: `${h}%` }}
                  />
                )
              )}
            </div>
          </CardContent>
        </Card>
        <CardShell rows={7} />
      </div>
    </div>
  )
}
