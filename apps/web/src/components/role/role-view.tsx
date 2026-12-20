"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "next/navigation";
import { BackLink, Loading, Notice } from "@/components/ui/feedback";
import { step } from "@/components/ui/mark";
import { AnimatedNumber } from "@/components/ui/number";
import { WorkingTitle } from "@/components/ui/working";
import { errorMessage } from "@/lib/api";
import { FAMILY } from "@/lib/format";
import { queries } from "@/lib/queries";
import { GapView } from "./gap-view";
import { PlanChat } from "./plan-chat";
import { Routes } from "./routes";

export function RoleView() {
  const { id, slug } = useParams<{ id: string; slug: string }>();
  const from = useSearchParams().get("from");
  const gap = useQuery(queries.gap(id, slug));
  const paths = useQuery(queries.paths(id, slug, from));
  const title = useQuery(queries.roles()).data?.items.find((r) => r.slug === slug)?.title;
  const back = `/resumes/${id}${from ? `?from=${from}` : ""}`;

  if (gap.error)
    return (
      <>
        <BackLink href={back}>Your profile</BackLink>
        <Notice tone="bad" className="mt-4">
          {errorMessage(gap.error)}
        </Notice>
      </>
    );
  if (!gap.data)
    return (
      <>
        <BackLink href={back}>Your profile</BackLink>
        <div className="now-rise mt-4" style={step(5)}>
          <p role="status" className="text-2xl font-medium">
            <WorkingTitle>{`Comparing your skills with ${title ?? "this role"}`}</WorkingTitle>
          </p>
          <p className="mt-2 text-muted">
            Looked up in the skills database, with no AI model. If the server was asleep, this can
            take a minute.
          </p>
        </div>
        <Loading className="mt-8" lines={6} />
      </>
    );

  const { role, readiness } = gap.data;
  return (
    <>
      <BackLink href={back}>Your profile</BackLink>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
        <div className="now-rise min-w-0">
          <h1 className="text-[2.3rem] leading-[1.06] tracking-[-0.025em] sm:text-[3.5rem]">
            {role.title}
          </h1>
          <p className="mt-2 text-muted">
            {FAMILY[role.family] ?? role.family}
            {role.isEntryLevel && ", entry level"}
            {paths.data && `. Starting from ${paths.data.from.title}`}
            {paths.data?.inferred &&
              !paths.data.confident &&
              ", our best guess, which you can change on your profile"}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-[4rem] leading-[0.95] font-medium tracking-[-0.04em] tabular-nums sm:text-[6rem]">
            <AnimatedNumber value={Math.round(readiness * 100)} suffix="%" />
          </p>
          <p className="mt-1 text-muted">ready, weighted by how much each skill matters</p>
        </div>
      </div>

      {paths.error && (
        <Notice tone="bad" className="mt-10">
          {errorMessage(paths.error)}
        </Notice>
      )}
      {paths.data ? (
        <Routes data={paths.data} />
      ) : (
        !paths.error && <Loading className="mt-12" lines={2} />
      )}

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] items-start gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <GapView gap={gap.data} />
        <div className="lg:sticky lg:top-22">
          <PlanChat resumeId={id} target={slug} targetTitle={role.title} from={from} />
        </div>
      </div>
    </>
  );
}
