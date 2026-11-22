import { Skeleton } from "@/components/ui/skeleton"

/**
 * Loading state for /cicd/controls, in the page's own shape: the posture
 * card (dial plus the list of gaps), the tab bar and the gate matrix.
 */
export function ControlsSkeleton({ header = false }: { header?: boolean }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex animate-in flex-col gap-6 duration-300 fade-in-0 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading controls</span>
      {header && (
        <div className="space-y-2 border-b border-border/70 pb-5">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-[32rem] max-w-full" />
        </div>
      )}
      <div className="grid overflow-hidden rounded-xl border bg-card lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="flex items-center gap-4 border-b p-5 lg:border-r lg:border-b-0">
          <Skeleton className="size-26 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
        <div className="space-y-4 p-5">
          <Skeleton className="h-4 w-44" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="hidden h-2 w-28 sm:block" />
              <Skeleton className="h-4 w-12" />
            </div>
          ))}
        </div>
      </div>
      <Skeleton className="h-8 w-[28rem] max-w-full rounded-lg" />
      <div className="space-y-3">
        <Skeleton className="h-4 w-32" />
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {Array.from({ length: 8 }, (_, row) => (
            <div key={row} className="flex items-center gap-4 px-5 py-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3 w-80 max-w-full" />
              </div>
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton
                  key={i}
                  className="hidden h-7 w-20 rounded-lg md:block"
                />
              ))}
              <Skeleton className="hidden h-4 w-24 lg:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
