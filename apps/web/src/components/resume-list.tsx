"use client";

import Link from "next/link";
import { ResumeList as ResumeListSchema } from "@careerpath/contracts";
import { relativeTime } from "@/lib/format";
import { useFetch } from "@/lib/use-live";
import { Badge, Card, CardTitle } from "./ui";

const STATUS_TONE = { succeeded: "good", failed: "bad" } as const;

export function ResumeList() {
  const { data } = useFetch("/resumes", ResumeListSchema);
  if (!data || data.items.length === 0) return null;
  return (
    <Card>
      <CardTitle>Your recent resumes</CardTitle>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {data.items.map((r) => (
          <li key={r.id}>
            <Link
              href={`/resumes/${r.id}`}
              className="flex items-center justify-between py-2.5 text-sm hover:text-indigo-600 dark:hover:text-indigo-400"
            >
              <span>Uploaded {relativeTime(r.createdAt)}</span>
              <Badge
                tone={
                  r.status in STATUS_TONE
                    ? STATUS_TONE[r.status as keyof typeof STATUS_TONE]
                    : "accent"
                }
              >
                {r.status}
              </Badge>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
