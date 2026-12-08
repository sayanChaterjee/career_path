"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Gap, PathList } from "@careerpath/contracts";
import { FAMILY } from "@/lib/format";
import { useFetch } from "@/lib/use-live";
import { GapView } from "./gap-view";
import { PathGraph } from "./path-graph";
import { PlanChat } from "./plan-chat";
import { BackLink, Badge, Loading, Notice } from "./ui";

export function RoleView() {
  const { id, slug } = useParams<{ id: string; slug: string }>();
  const from = useSearchParams().get("from");
  const q = from ? `&from=${from}` : "";
  const gap = useFetch(`/resumes/${id}/gap?role=${slug}`, Gap);
  const paths = useFetch(`/resumes/${id}/paths?to=${slug}${q}`, PathList);
  const back = `/resumes/${id}${from ? `?from=${from}` : ""}`;

  if (gap.error) return <Notice tone="bad">{gap.error}</Notice>;
  if (!gap.data) return <Loading label="Comparing your skills with the role" />;

  const role = gap.data.role;
  return (
    <div className="space-y-6">
      <BackLink href={back}>Your profile</BackLink>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{role.title}</h1>
          <Badge>{FAMILY[role.family] ?? role.family}</Badge>
          {role.isEntryLevel && <Badge tone="good">entry level</Badge>}
        </div>
        {paths.data && (
          <p className="mt-1 text-sm text-zinc-500">
            Starting from {paths.data.from.title}
            {paths.data.inferred &&
              !paths.data.confident &&
              " (our best guess; change it on your profile)"}
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {paths.error && <Notice tone="bad">{paths.error}</Notice>}
          {paths.data ? (
            <PathGraph data={paths.data} />
          ) : (
            !paths.error && <Loading label="Finding routes" />
          )}
          <GapView gap={gap.data} />
        </div>
        <div className="lg:sticky lg:top-6 lg:self-start">
          <PlanChat resumeId={id} target={slug} targetTitle={role.title} from={from} />
        </div>
      </div>
    </div>
  );
}
