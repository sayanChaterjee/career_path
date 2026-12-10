"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "next/navigation";
import { FadeIn } from "@/components/fx/reveal";
import { Badge } from "@/components/ui/badge";
import { BackLink, Notice, SkeletonCard } from "@/components/ui/feedback";
import { errorMessage } from "@/lib/api";
import { FAMILY } from "@/lib/format";
import { queries } from "@/lib/queries";
import { GapView } from "./gap-view";
import { PathGraph } from "./path-graph";
import { PlanChat } from "./plan-chat";

export function RoleView() {
  const { id, slug } = useParams<{ id: string; slug: string }>();
  const from = useSearchParams().get("from");
  const gap = useQuery(queries.gap(id, slug));
  const paths = useQuery(queries.paths(id, slug, from));
  const back = `/resumes/${id}${from ? `?from=${from}` : ""}`;

  if (gap.error) return <Notice tone="bad">{errorMessage(gap.error)}</Notice>;
  if (!gap.data)
    return (
      <div className="space-y-4">
        <SkeletonCard lines={1} />
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonCard lines={5} />
          <SkeletonCard lines={4} />
        </div>
      </div>
    );

  const role = gap.data.role;
  return (
    <div className="space-y-6">
      <BackLink href={back}>Your profile</BackLink>
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="animate-fade-up text-3xl font-semibold tracking-tight sm:text-4xl">
            <span className="text-gradient">{role.title}</span>
          </h1>
          <Badge>{FAMILY[role.family] ?? role.family}</Badge>
          {role.isEntryLevel && <Badge tone="good">entry level</Badge>}
        </div>
        {paths.data && (
          <p className="mt-2 animate-fade-up text-sm text-muted [animation-delay:0.1s]">
            Starting from {paths.data.from.title}
            {paths.data.inferred &&
              !paths.data.confident &&
              " (our best guess; change it on your profile)"}
          </p>
        )}
      </div>

      {paths.error && <Notice tone="bad">{errorMessage(paths.error)}</Notice>}
      <FadeIn>
        {paths.data ? <PathGraph data={paths.data} /> : !paths.error && <SkeletonCard lines={4} />}
      </FadeIn>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <FadeIn delay={0.08}>
          <GapView gap={gap.data} />
        </FadeIn>
        <FadeIn delay={0.12} className="lg:sticky lg:top-24 lg:self-start">
          <PlanChat resumeId={id} target={slug} targetTitle={role.title} from={from} />
        </FadeIn>
      </div>
    </div>
  );
}
