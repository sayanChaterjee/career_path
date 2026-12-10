"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Trash2 } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ResumeView as Resume } from "@careerpath/contracts";
import { FadeIn } from "@/components/fx/reveal";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { BackLink, Notice, SkeletonCard, Spinner } from "@/components/ui/feedback";
import { AnimatedNumber } from "@/components/ui/number";
import { errorMessage } from "@/lib/api";
import { pct } from "@/lib/format";
import { useLiveQuery } from "@/lib/live";
import { useDeleteResume } from "@/lib/mutations";
import { queries } from "@/lib/queries";
import { Progress } from "./progress";
import { CurrentRoleCard, Destinations } from "./role-panels";
import { SkillsPanel } from "./skills-panel";

const finished = (r: Resume) => r.status === "succeeded" || r.status === "failed";

function Experience({ items }: { items: Resume["experiences"] }) {
  if (items.length === 0) return null;
  return (
    <Card>
      <CardTitle icon={<Briefcase />}>Experience</CardTitle>
      <ol className="relative space-y-5 border-l border-line pl-5">
        {items.map((e) => (
          <li key={e.position} className="relative text-sm">
            <span
              aria-hidden
              className={`absolute top-1.5 -left-[24.5px] size-2 rounded-full ring-4 ring-raised ${e.isCurrent ? "bg-brand" : "bg-zinc-600"}`}
            />
            <p className="font-medium">
              {e.title}
              {e.organization && (
                <span className="font-normal text-subtle"> · {e.organization}</span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-subtle tabular-nums">
              {e.startDate ?? "?"} – {e.isCurrent ? "present" : (e.endDate ?? "?")}
            </p>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function Stats({ resume }: { resume: Resume }) {
  const fit = useQuery(queries.fit(resume.id));
  const best = fit.data?.items[0];
  const strong = resume.skills.filter((s) => s.confidence >= 0.85).length;
  const items = [
    {
      label: "Skills proven",
      value: <AnimatedNumber value={resume.skills.length} />,
      hint: `${strong} strong`,
    },
    {
      label: "Roles held",
      value: <AnimatedNumber value={resume.experiences.length} />,
      hint: "from your experience",
    },
    {
      label: "Best fit",
      value: best ? <AnimatedNumber value={Math.round(best.readiness * 100)} suffix="%" /> : "–",
      hint: best ? best.title : "working it out",
    },
  ];
  return (
    <div className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-2xl border border-line bg-raised/80">
      {items.map((s) => (
        <div key={s.label} className="px-4 py-4 sm:px-6 sm:py-5">
          <p className="text-[11px] tracking-[0.14em] text-subtle uppercase">{s.label}</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
            {s.value}
          </p>
          <p className="mt-0.5 truncate text-xs text-subtle" title={s.hint}>
            {s.hint}
          </p>
        </div>
      ))}
    </div>
  );
}

export function ResumeView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const from = useSearchParams().get("from");
  const resume = useLiveQuery({
    ...queries.resume(id),
    events: `/resumes/${id}/events`,
    isDone: finished,
  });
  const remove = useDeleteResume(id);
  const [confirming, setConfirming] = useState(false);
  const client = useQueryClient();
  const wasDegraded = useRef<boolean | null>(null);
  const degraded = resume.data?.degraded ?? null;

  useEffect(() => {
    if (degraded === null) return;
    if (wasDegraded.current === true && !degraded)
      void client.invalidateQueries({ queryKey: ["resume", id] });
    wasDegraded.current = degraded;
  }, [client, degraded, id]);

  const choose = (slug: string | null) =>
    router.replace(slug ? `${pathname}?from=${slug}` : pathname, { scroll: false });

  if (resume.error && !resume.data) return <Notice tone="bad">{errorMessage(resume.error)}</Notice>;
  if (!resume.data)
    return (
      <div className="space-y-4">
        <SkeletonCard lines={1} />
        <SkeletonCard lines={4} />
      </div>
    );
  const data = resume.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink href="/">All resumes</BackLink>
        <AnimatePresence mode="wait" initial={false}>
          {confirming ? (
            <m.div
              key="confirm"
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-2"
            >
              <span className="text-sm text-muted">Delete this resume?</span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirming(false)}
                disabled={remove.isPending}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-rose-500 text-white shadow-none hover:bg-rose-400"
                disabled={remove.isPending}
                onClick={() => remove.mutate(undefined, { onSuccess: () => router.push("/") })}
              >
                {remove.isPending ? <Spinner /> : <Trash2 />} Delete
              </Button>
            </m.div>
          ) : (
            <m.div
              key="ask"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
                <Trash2 /> Delete resume
              </Button>
            </m.div>
          )}
        </AnimatePresence>
      </div>
      {remove.error && <Notice tone="bad">{errorMessage(remove.error)}</Notice>}

      {data.status === "failed" && (
        <Notice tone="bad">
          <p className="font-medium">We could not read this resume.</p>
          <p className="mt-1 opacity-80">{data.error?.message ?? "Unknown error"}</p>
        </Notice>
      )}

      {!finished(data) && <Progress status={data.status} />}

      {data.status === "succeeded" && (
        <>
          <div>
            <h1 className="animate-fade-up text-3xl font-semibold tracking-tight sm:text-4xl">
              Your <span className="text-gradient">profile</span>
            </h1>
            <p className="mt-2 animate-fade-up text-sm text-muted [animation-delay:0.1s]">
              Analysed {new Date(data.createdAt).toLocaleDateString()} ·{" "}
              {pct(
                data.skills.length
                  ? data.skills.filter((s) => s.confidence >= 0.85).length / data.skills.length
                  : 0,
              )}{" "}
              of skills strongly evidenced
            </p>
          </div>
          {data.degraded && (
            <Notice tone="warn">
              The AI model was busy, so skills were found by keyword matching only and some may be
              missing.
              {data.upgradeAt
                ? ` We will try the AI model again automatically around ${new Date(data.upgradeAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}; this page updates by itself.`
                : " Upload it again later for a full analysis."}
            </Notice>
          )}
          <FadeIn>
            <Stats resume={data} />
          </FadeIn>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="space-y-4">
              <FadeIn delay={0.05}>
                <CurrentRoleCard resumeId={id} chosen={from} onChoose={choose} />
              </FadeIn>
              <FadeIn delay={0.1}>
                <SkillsPanel skills={data.skills} unmatched={data.unmatched} />
              </FadeIn>
              <FadeIn delay={0.15}>
                <Experience items={data.experiences} />
              </FadeIn>
            </div>
            <FadeIn delay={0.1}>
              <Destinations resumeId={id} from={from} />
            </FadeIn>
          </div>
        </>
      )}
    </div>
  );
}
