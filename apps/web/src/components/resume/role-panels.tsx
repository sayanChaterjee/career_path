"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Compass, MapPin, RotateCcw, Sparkles, Telescope } from "lucide-react";
import { m } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Notice, Skeleton } from "@/components/ui/feedback";
import { Meter } from "@/components/ui/meter";
import { errorMessage } from "@/lib/api";
import { pct, seniorityText } from "@/lib/format";
import { queries } from "@/lib/queries";
import { RoleSelect } from "./role-select";

export function CurrentRoleCard({
  resumeId,
  chosen,
  onChoose,
}: {
  resumeId: string;
  chosen: string | null;
  onChoose: (slug: string | null) => void;
}) {
  const { data, error } = useQuery(queries.currentRole(resumeId));
  const roles = useQuery(queries.roles()).data;
  if (error) return <Notice tone="bad">{errorMessage(error)}</Notice>;
  if (!data)
    return (
      <Card glow={false}>
        <Skeleton className="h-3 w-28" />
        <Skeleton className="mt-5 h-8 w-1/2" />
        <Skeleton className="mt-3 h-3 w-3/4" />
        <Skeleton className="mt-6 h-10 w-full" />
      </Card>
    );

  const chosenRole = chosen ? roles?.items.find((r) => r.slug === chosen) : null;
  const shown = chosenRole ?? data.role;
  const seniority = seniorityText(data.seniority);
  const ask = !chosen && !data.confident;

  return (
    <Card>
      <CardTitle icon={<MapPin />}>Where you are now</CardTitle>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-2xl font-semibold tracking-tight">{shown.title}</p>
        {seniority && <Badge tone="accent">{seniority}</Badge>}
      </div>
      <p className="mt-1.5 text-sm text-subtle">
        {chosen
          ? "Chosen by you."
          : data.basis === "title"
            ? `From your latest job title${data.title ? `, “${data.title}”` : ""}, and your skills.`
            : "From your skills; your resume has no clear job title."}
      </p>

      {ask && (
        <div className="mt-5">
          <Notice tone="warn">Not sure about this one. Which is closest to what you do now?</Notice>
          <div className="mt-3 flex flex-wrap gap-2">
            {data.candidates.map((c) => (
              <button
                key={c.slug}
                type="button"
                onClick={() => onChoose(c.slug)}
                className="rounded-full border border-line-strong bg-white/[0.02] px-3 py-1.5 text-sm transition-colors hover:border-brand/60 hover:bg-brand/10"
              >
                {c.title}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5 flex items-center gap-2">
        <RoleSelect
          className="flex-1"
          label={ask ? "None of these? Pick any role" : "Not right? Pick your role"}
          onChange={(slug) => onChoose(slug === data.role.slug ? null : slug)}
        />
        {chosen && (
          <button
            type="button"
            onClick={() => onChoose(null)}
            aria-label="Reset to the detected role"
            className="flex size-10 items-center justify-center rounded-xl border border-line-strong text-subtle transition-colors hover:text-fg"
          >
            <RotateCcw className="size-4" />
          </button>
        )}
      </div>
    </Card>
  );
}

function RoleRow({
  resumeId,
  slug,
  from,
  title,
  readiness,
  meta,
  index,
}: {
  resumeId: string;
  slug: string;
  from: string | null;
  title: string;
  readiness: number;
  meta?: ReactNode;
  index: number;
}) {
  const client = useQueryClient();
  const href = `/resumes/${resumeId}/roles/${slug}${from ? `?from=${from}` : ""}`;
  const prefetch = () => {
    void client.prefetchQuery(queries.gap(resumeId, slug));
    void client.prefetchQuery(queries.paths(resumeId, slug, from));
  };
  return (
    <m.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
    >
      <Link
        href={href}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        className="group block rounded-xl px-3 py-3 transition-colors hover:bg-white/[0.04]"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 font-medium">
            {title}
            <ArrowUpRight className="size-3.5 text-subtle opacity-0 transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
          </span>
          <span className="text-xs text-muted tabular-nums">{pct(readiness)}</span>
        </div>
        <Meter
          className="mt-2"
          value={readiness}
          tone={readiness >= 0.6 ? "good" : "brand"}
          label={`${title} readiness`}
        />
        {meta && <p className="mt-1.5 text-xs text-subtle">{meta}</p>}
      </Link>
    </m.li>
  );
}

function RowsSkeleton() {
  return (
    <div className="space-y-4 px-0.5">
      {[0, 1, 2, 3].map((i) => (
        <div key={i}>
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="mt-2.5 h-1.5 w-full" />
        </div>
      ))}
    </div>
  );
}

export function Destinations({ resumeId, from }: { resumeId: string; from: string | null }) {
  const router = useRouter();
  const next = useQuery(queries.nextRoles(resumeId, from));
  const fit = useQuery(queries.fit(resumeId));

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle icon={<Compass />}>Common next moves</CardTitle>
        {next.error && <Notice tone="bad">{errorMessage(next.error)}</Notice>}
        {next.isPending && <RowsSkeleton />}
        {next.data && (
          <>
            <p className="-mt-2 mb-3 text-sm leading-relaxed text-subtle">
              From {next.data.from.title}, ranked by how often people make the move.
            </p>
            <ul className="-mx-3 space-y-0.5">
              {next.data.items.slice(0, 6).map((r, i) => (
                <RoleRow
                  key={r.slug}
                  index={i}
                  resumeId={resumeId}
                  slug={r.slug}
                  from={from}
                  title={r.title}
                  readiness={r.readiness}
                  meta={r.via ? `via ${r.via}` : undefined}
                />
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card>
        <CardTitle icon={<Sparkles />}>Roles your skills fit best</CardTitle>
        {fit.error && <Notice tone="bad">{errorMessage(fit.error)}</Notice>}
        {fit.isPending && <RowsSkeleton />}
        {fit.data && (
          <ul className="-mx-3 space-y-0.5">
            {fit.data.items.slice(0, 5).map((r, i) => (
              <RoleRow
                key={r.slug}
                index={i}
                resumeId={resumeId}
                slug={r.slug}
                from={from}
                title={r.title}
                readiness={r.readiness}
                meta={
                  r.missingEssential > 0
                    ? `${r.missingEssential} essential skills to go`
                    : "every essential skill covered"
                }
              />
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardTitle icon={<Telescope />}>Somewhere else in mind?</CardTitle>
        <RoleSelect
          label="Choose a target role"
          onChange={(slug) =>
            router.push(`/resumes/${resumeId}/roles/${slug}${from ? `?from=${from}` : ""}`)
          }
        />
      </Card>
    </div>
  );
}
