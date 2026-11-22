import { TableSkeleton } from "@/components/shared/skeletons"
import { Skeleton } from "@/components/ui/skeleton"

function HeaderSkeleton() {
  return (
    <div className="space-y-2 border-b border-border/70 pb-5">
      <Skeleton className="h-3 w-16" />
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-4 w-[32rem] max-w-full" />
    </div>
  )
}

/**
 * Loading state for /cicd/runners, in the page's own shape: six stats, the
 * pools board with its capacity cells, two charts and the runner table.
 */
export function RunnersSkeleton({ header = false }: { header?: boolean }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex animate-in flex-col gap-6 duration-300 fade-in-0 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading runners</span>
      {header && <HeaderSkeleton />}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="space-y-3">
        <Skeleton className="h-4 w-24" />
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {Array.from({ length: 5 }, (_, row) => (
            <div
              key={row}
              className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1.1fr)_8.5rem_8.5rem_6.5rem_2rem] xl:items-center"
            >
              <div className="col-span-2 space-y-2 xl:col-span-1">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </div>
              <div className="col-span-2 flex flex-wrap gap-1.5 xl:col-span-1">
                {Array.from({ length: [8, 3, 12, 3, 3][row] }, (_, i) => (
                  <Skeleton key={i} className="size-6 rounded-md" />
                ))}
              </div>
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="col-span-2 h-8 xl:col-span-1" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Skeleton className="h-96 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
      <TableSkeleton rows={8} columns={7} />
    </div>
  )
}
