import { Page } from "@/components/layout/shell";
import { Skeleton } from "@/components/ui/feedback";

export default function RoleLoading() {
  return (
    <Page>
      <div role="status" aria-label="Loading">
        <Skeleton className="mt-3 h-4 w-28" />
        <div className="mt-6 flex items-end justify-between gap-8">
          <Skeleton className="h-14 w-1/2" />
          <Skeleton className="h-20 w-40" />
        </div>
        <div className="mt-12 space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </div>
    </Page>
  );
}
