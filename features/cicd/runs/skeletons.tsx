import { TableSkeleton } from "@/components/shared/skeletons"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/** Runs list while loading: stat row, saved views, then the table frame. */
export function RunsListSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex animate-in flex-col gap-6 duration-300 fade-in-0 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading runs</span>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i} size="sm" className="gap-3">
            <CardHeader className="gap-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-8 w-14" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-3 w-32 max-w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex gap-1">
          {["w-24", "w-24", "w-20", "w-36", "w-16"].map((w, i) => (
            <Skeleton key={i} className={`h-8 ${w} rounded-lg`} />
          ))}
        </div>
        <TableSkeleton rows={10} columns={7} />
      </div>
    </div>
  )
}

/** Run record while loading: toolbar, title, graph card, tabs, two columns. */
export function RunRecordSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex animate-in flex-col gap-6 duration-300 fade-in-0 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading run</span>
      <div className="-mx-4 -mt-4 flex items-center gap-3 border-b px-4 py-2 lg:-mx-6 lg:-mt-6 lg:px-6">
        <Skeleton className="size-6 rounded-md" />
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-5 w-24 rounded-full" />
        <Skeleton className="h-5 w-12 rounded-full" />
        <div className="ml-auto flex gap-2">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="size-8" />
          <Skeleton className="size-8" />
          <Skeleton className="size-8" />
        </div>
      </div>
      <div className="-mt-2 flex flex-col gap-3">
        <Skeleton className="h-7 w-80 max-w-full" />
        <Skeleton className="h-4 w-[28rem] max-w-full" />
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-7 w-28 rounded-md" />
          ))}
        </div>
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </CardHeader>
        <CardContent>
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 4 }).map((_, s) => (
              <div
                key={s}
                className="flex w-60 shrink-0 flex-col gap-2 rounded-xl bg-muted/40 p-3"
              >
                <Skeleton className="h-3 w-16" />
                {Array.from({ length: s === 0 ? 3 : s === 1 ? 2 : 1 }).map(
                  (_, j) => (
                    <Skeleton key={j} className="h-11 w-full rounded-lg" />
                  )
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <div className="flex gap-4 border-b pb-2">
        {["w-20", "w-28", "w-14", "w-20", "w-24", "w-20", "w-16"].map(
          (w, i) => (
            <Skeleton key={i} className={`h-4 ${w}`} />
          )
        )}
      </div>
      <div className="record-grid items-start">
        <Card>
          <CardHeader>
            <Skeleton className="h-4 w-24" />
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-3.5 w-36 shrink-0" />
                <Skeleton
                  className="h-3.5"
                  style={{
                    width: `${18 + ((i * 37) % 40)}%`,
                    marginLeft: `${(i * 9) % 40}%`,
                  }}
                />
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-4 w-20" />
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="flex justify-between gap-4">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
