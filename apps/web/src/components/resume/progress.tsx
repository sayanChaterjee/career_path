"use client";

import { Check } from "lucide-react";
import { m } from "motion/react";
import type { ResumeStatus } from "@careerpath/contracts";
import { Card, CardTitle } from "@/components/ui/card";
import { cx } from "@/lib/cx";

const STEPS: { status: ResumeStatus; label: string; detail: string }[] = [
  { status: "queued", label: "Waiting in the queue", detail: "A worker picks it up" },
  { status: "parsing", label: "Reading the file", detail: "Text, sections and dates" },
  {
    status: "extracting",
    label: "Finding skills and jobs",
    detail: "Each skill with the line that shows it",
  },
  {
    status: "matching",
    label: "Matching to the skills database",
    detail: "Synonyms, families and alternatives",
  },
];

export function Progress({ status }: { status: ResumeStatus }) {
  const at = Math.max(
    0,
    STEPS.findIndex((s) => s.status === status),
  );
  return (
    <Card className="mx-auto max-w-xl">
      <CardTitle>Analysing your resume</CardTitle>
      <ol className="relative space-y-1">
        <span aria-hidden className="absolute top-6 bottom-6 left-[15px] w-px bg-line">
          <m.span
            className="absolute inset-x-0 top-0 block bg-linear-to-b from-brand to-brand-2"
            initial={{ height: "0%" }}
            animate={{ height: `${(at / (STEPS.length - 1)) * 100}%` }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          />
        </span>
        {STEPS.map((s, i) => {
          const state = i < at ? "done" : i === at ? "active" : "todo";
          return (
            <li key={s.status} className="relative flex items-start gap-4 py-2.5">
              <span
                className={cx(
                  "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-500",
                  state === "done" && "border-brand/50 bg-brand/20 text-brand",
                  state === "active" && "border-brand bg-ink",
                  state === "todo" && "border-line-strong bg-ink",
                )}
              >
                {state === "done" && <Check className="size-4" />}
                {state === "active" && (
                  <span className="size-2.5 animate-pulse-ring rounded-full bg-brand" />
                )}
              </span>
              <div className="pt-1">
                <p
                  className={cx(
                    "text-sm font-medium",
                    state === "active" && "text-shimmer",
                    state === "todo" && "text-subtle",
                  )}
                >
                  {s.label}
                </p>
                <p className="text-xs text-subtle">{s.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 border-t border-line pt-4 text-xs text-subtle">
        Usually under 30 seconds. If the server was asleep, the first step can take a minute.
      </p>
    </Card>
  );
}
