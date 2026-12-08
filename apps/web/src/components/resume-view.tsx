"use client";

import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ResumeView as ResumeSchema, type ResumeStatus } from "@careerpath/contracts";
import { z } from "zod";
import { apiSend, errorMessage } from "@/lib/api";
import { useLive } from "@/lib/use-live";
import { CurrentRoleCard, Destinations } from "./role-panels";
import { SkillsPanel } from "./skills-panel";
import { BackLink, Button, Card, CardTitle, Loading, Notice, Spinner, cx } from "./ui";

const STEPS: { status: ResumeStatus; label: string }[] = [
  { status: "queued", label: "Waiting in the queue" },
  { status: "parsing", label: "Reading the file" },
  { status: "extracting", label: "Finding skills and jobs" },
  { status: "matching", label: "Matching to the skills database" },
];

const done = (r: z.infer<typeof ResumeSchema>) => r.status === "succeeded" || r.status === "failed";

function Progress({ status }: { status: ResumeStatus }) {
  const at = STEPS.findIndex((s) => s.status === status);
  return (
    <Card>
      <CardTitle>Analysing your resume</CardTitle>
      <ol className="space-y-3">
        {STEPS.map((s, i) => (
          <li key={s.status} className="flex items-center gap-3 text-sm">
            {i < at ? (
              <span className="flex size-5 items-center justify-center rounded-full bg-emerald-500 text-xs text-white">
                ✓
              </span>
            ) : i === at ? (
              <Spinner className="size-5 text-indigo-500" />
            ) : (
              <span className="size-5 rounded-full border-2 border-zinc-300 dark:border-zinc-700" />
            )}
            <span className={cx(i > at && "text-zinc-400")}>{s.label}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-zinc-500">
        Usually under 30 seconds. If the server was asleep, the first step can take a minute.
      </p>
    </Card>
  );
}

function Experience({ items }: { items: z.infer<typeof ResumeSchema>["experiences"] }) {
  if (items.length === 0) return null;
  return (
    <Card>
      <CardTitle>Experience</CardTitle>
      <ol className="space-y-3">
        {items.map((e) => (
          <li key={e.position} className="text-sm">
            <p className="font-medium">
              {e.title}
              {e.organization && (
                <span className="font-normal text-zinc-500"> · {e.organization}</span>
              )}
            </p>
            <p className="text-xs text-zinc-500">
              {e.startDate ?? "?"} – {e.isCurrent ? "present" : (e.endDate ?? "?")}
            </p>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function ResumeView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const from = params.get("from");
  const { data, error } = useLive(`/resumes/${id}`, ResumeSchema, done);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const choose = (slug: string | null) => {
    router.replace(slug ? `${pathname}?from=${slug}` : pathname, { scroll: false });
  };

  const remove = async () => {
    if (!window.confirm("Delete this resume and everything found in it?")) return;
    setDeleting(true);
    try {
      await apiSend("DELETE", `/resumes/${id}`, z.unknown());
      router.push("/");
    } catch (err) {
      setDeleteError(errorMessage(err));
      setDeleting(false);
    }
  };

  if (error && !data) return <Notice tone="bad">{error}</Notice>;
  if (!data) return <Loading label="Loading your resume" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink href="/">All resumes</BackLink>
        <Button variant="danger" onClick={remove} disabled={deleting}>
          {deleting ? "Deleting…" : "Delete resume"}
        </Button>
      </div>
      {deleteError && <Notice tone="bad">{deleteError}</Notice>}

      {data.status === "failed" && (
        <Notice tone="bad">
          <p className="font-medium">We could not read this resume.</p>
          <p className="mt-1">{data.error?.message ?? "Unknown error"}</p>
        </Notice>
      )}

      {!done(data) && <Progress status={data.status} />}

      {data.status === "succeeded" && (
        <>
          {data.degraded && (
            <Notice tone="warn">
              The AI model was unavailable, so skills were found by keyword matching only. Some may
              be missing.
            </Notice>
          )}
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="space-y-6">
              <CurrentRoleCard resumeId={id} chosen={from} onChoose={choose} />
              <SkillsPanel skills={data.skills} unmatched={data.unmatched} />
              <Experience items={data.experiences} />
            </div>
            <Destinations resumeId={id} from={from} />
          </div>
        </>
      )}
    </div>
  );
}
