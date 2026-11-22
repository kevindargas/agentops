import { Skeleton } from "@/components/ui/skeleton"
import { EnvironmentsSkeleton } from "@/features/cicd/environments/skeleton"

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 border-b border-border/70 pb-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <EnvironmentsSkeleton />
    </div>
  )
}
