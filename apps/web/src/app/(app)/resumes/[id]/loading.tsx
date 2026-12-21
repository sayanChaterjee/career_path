import { Page } from "@/components/layout/shell";
import { Skeleton } from "@/components/ui/feedback";

export default function ProfileLoading() {
  return (
    <Page>
      <div role="status" aria-label="Loading">
        <Skeleton className="mt-3 h-4 w-28" />
        <Skeleton className="mt-8 h-4 w-32" />
        <Skeleton className="mt-3 h-11 w-2/5" />
        <div className="mt-12 grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1.95fr)_minmax(0,1fr)]">
          <Skeleton className="h-[28rem]" />
          <div className="space-y-7">
            {[0, 1, 2, 3].map((i) => (
              <div key={i}>
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="mt-3 h-1.5 w-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Page>
  );
}
