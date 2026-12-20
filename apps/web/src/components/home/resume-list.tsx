"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Skeleton } from "@/components/ui/feedback";
import { ScanBar, step } from "@/components/ui/mark";
import { relativeTime } from "@/lib/format";
import { queries } from "@/lib/queries";

export function ResumeList() {
  const client = useQueryClient();
  const { data, isPending } = useQuery(queries.resumes());

  return (
    <section>
      <h2 className="text-xl">Your resumes</h2>
      {isPending && (
        <div role="status" aria-label="Loading" className="mt-6 space-y-7">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      )}
      {data?.items.length === 0 && (
        <p className="mt-3 text-muted">None yet. The ones you upload will be listed here.</p>
      )}
      {data && data.items.length > 0 && (
        <ul className="-mx-3 mt-3">
          {data.items.map((r, i) => (
            <li key={r.id} className="now-rise" style={step(i)}>
              <Link
                href={`/resumes/${r.id}`}
                onPointerEnter={() => void client.prefetchQuery(queries.resume(r.id))}
                className="flex min-h-15 items-center justify-between gap-4 rounded-lg px-3 transition-colors hover:bg-elevated"
              >
                <span className="font-medium">Uploaded {relativeTime(r.createdAt)}</span>
                <span className="text-[15px] text-subtle">
                  {r.status === "succeeded" ? (
                    "Ready"
                  ) : r.status === "failed" ? (
                    <span className="text-bad">Could not be read</span>
                  ) : (
                    <>
                      Reading
                      <ScanBar className="mt-1 w-14" />
                    </>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
