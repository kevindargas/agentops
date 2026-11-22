import { Skeleton } from "@/components/ui/skeleton"

/** Loading placeholder that mirrors the Environments page: stats, tabs, two lanes. */
export function EnvironmentsSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading environments"
      className="flex flex-col gap-6"
    >
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
          >
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
        ))}
      </div>
      <Skeleton className="h-8 w-80 max-w-full rounded-lg" />
      {[5, 2].map((rows, lane) => (
        <div
          key={lane}
          className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"
        >
          <div className="flex items-center gap-3 border-b px-4 py-3">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-3 w-40" />
          </div>
          <div className="divide-y">
            {Array.from({ length: rows }).map((_, r) => (
              <div key={r} className="flex items-start gap-6 px-4 py-3">
                <div className="hidden w-40 shrink-0 flex-col gap-2 md:flex">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <Skeleton className="h-0.5 w-full" />
                  <div className="flex gap-6 overflow-hidden">
                    {Array.from({ length: lane === 0 ? 5 : 2 }).map((_, c) => (
                      <div key={c} className="flex flex-1 flex-col gap-1.5">
                        <Skeleton className="h-5 w-20" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
