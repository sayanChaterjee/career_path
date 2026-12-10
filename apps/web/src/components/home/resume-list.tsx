"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, FileText } from "lucide-react";
import { m } from "motion/react";
import Link from "next/link";
import type { ResumeStatus } from "@careerpath/contracts";
import { Badge, type Tone } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { relativeTime } from "@/lib/format";
import { queries } from "@/lib/queries";

const STATUS: Partial<Record<ResumeStatus, [Tone, string]>> = {
  succeeded: ["good", "ready"],
  failed: ["bad", "failed"],
};

export function ResumeList() {
  const client = useQueryClient();
  const { data, isPending } = useQuery(queries.resumes());

  if (isPending)
    return (
      <Card glow={false}>
        <Skeleton className="h-3 w-32" />
        <Skeleton className="mt-5 h-10 w-full" />
        <Skeleton className="mt-2 h-10 w-full" />
      </Card>
    );
  if (!data || data.items.length === 0) return null;

  return (
    <Card>
      <CardTitle icon={<FileText />}>Your resumes</CardTitle>
      <ul className="-mx-2 space-y-1">
        {data.items.map((r, i) => {
          const [tone, label] = STATUS[r.status] ?? ["accent", r.status];
          return (
            <m.li
              key={r.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.04, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            >
              <Link
                href={`/resumes/${r.id}`}
                onPointerEnter={() => void client.prefetchQuery(queries.resume(r.id))}
                className="group flex items-center justify-between gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-3 text-sm">
                  <span className="flex size-8 items-center justify-center rounded-lg border border-line bg-elevated text-subtle transition-colors group-hover:text-brand">
                    <FileText className="size-4" />
                  </span>
                  Uploaded {relativeTime(r.createdAt)}
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={tone}>{label}</Badge>
                  <ArrowUpRight className="size-4 text-subtle transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-fg" />
                </span>
              </Link>
            </m.li>
          );
        })}
      </ul>
    </Card>
  );
}
