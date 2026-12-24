"use client";

import { startNavigation } from "@/components/fx/nav-progress";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Loading, Notice, Skeleton } from "@/components/ui/feedback";
import { step } from "@/components/ui/mark";
import { Meter } from "@/components/ui/meter";
import { errorMessage } from "@/lib/api";
import { pct, seniorityText } from "@/lib/format";
import { queries } from "@/lib/queries";
import { RoleSelect } from "./role-select";

export function CurrentRole({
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
  if (error)
    return (
      <Notice tone="bad" className="mt-4">
        {errorMessage(error)}
      </Notice>
    );
  if (!data) return <Loading lines={1} className="mt-6" />;

  const chosenRole = chosen ? roles?.items.find((r) => r.slug === chosen) : null;
  const shown = chosenRole ?? data.role;
  const seniority = seniorityText(data.seniority);
  const ask = !chosen && !data.confident;

  return (
    <div className="mt-2 flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
      <div className="now-rise min-w-0">
        <p className="text-muted">Where you are now</p>
        <h1 className="mt-1 text-[2.1rem] leading-[1.1] tracking-[-0.02em] sm:text-5xl">
          {shown.title}
        </h1>
        <p className="mt-2 text-muted">
          {seniority && <span className="text-fg">{seniority}. </span>}
          {chosen
            ? "Chosen by you"
            : data.basis === "title"
              ? `From your latest job title${data.title ? `, “${data.title}”` : ""}, and your skills`
              : "From your skills, because your resume has no clear job title"}
        </p>
        {ask && (
          <div className="mt-5">
            <p className="font-medium">
              We are not sure about this one. Which is closest to what you do now?
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {data.candidates.map((c) => (
                <Button key={c.slug} size="sm" variant="secondary" onClick={() => onChoose(c.slug)}>
                  {c.title}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex w-full max-w-80 items-center gap-2">
        <RoleSelect
          className="min-w-0 flex-1"
          label={ask ? "None of these? Pick any role" : "Not right? Pick your role"}
          onChange={(slug) => onChoose(slug === data.role.slug ? null : slug)}
        />
        {chosen && (
          <Button size="sm" variant="ghost" onClick={() => onChoose(null)}>
            Reset
          </Button>
        )}
      </div>
    </div>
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
    <li className="now-rise" style={step(index)}>
      <Link
        href={href}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        className="block rounded-lg p-3 transition-colors hover:bg-elevated"
      >
        <span className="mb-2 flex items-baseline justify-between gap-4 font-medium">
          {title}
          <span className="tabular-nums">{pct(readiness)}</span>
        </span>
        <Meter value={readiness} label={`${title} readiness`} i={index} />
        {meta && <span className="mt-2 block text-[15px] text-subtle">{meta}</span>}
      </Link>
    </li>
  );
}

function RowsSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="mt-5 space-y-7">
      {[0, 1, 2, 3].map((i) => (
        <div key={i}>
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="mt-3 h-1.5 w-full" />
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
    <aside className="min-w-0 space-y-12">
      <section>
        <h2 className="text-xl">Suggested next moves</h2>
        {next.data && (
          <p className="mt-1 text-[15px] text-muted">
            From {next.data.from.title}. The bar shows how much of each role you already cover.
          </p>
        )}
        {next.error && (
          <Notice tone="bad" className="mt-3">
            {errorMessage(next.error)}
          </Notice>
        )}
        {next.isPending && <RowsSkeleton />}
        {next.data && (
          <ul className="-mx-3 mt-2">
            {next.data.items.slice(0, 6).map((r, i) => (
              <RoleRow
                key={r.slug}
                index={i}
                resumeId={resumeId}
                slug={r.slug}
                from={from}
                title={r.title}
                readiness={r.readiness}
                meta={r.via ? `Through ${r.via}` : undefined}
              />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-xl">Roles your skills fit best</h2>
        {fit.error && (
          <Notice tone="bad" className="mt-3">
            {errorMessage(fit.error)}
          </Notice>
        )}
        {fit.isPending && <RowsSkeleton />}
        {fit.data && (
          <ul className="-mx-3 mt-2">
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
                    ? `${r.missingEssential} essential ${r.missingEssential === 1 ? "skill" : "skills"} to go`
                    : "Every essential skill covered"
                }
              />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-xl">Somewhere else in mind?</h2>
        <RoleSelect
          className="mt-3"
          label="Choose a target role"
          onChange={(slug) => {
            startNavigation();
            void router.push(`/resumes/${resumeId}/roles/${slug}${from ? `?from=${from}` : ""}`);
          }}
        />
      </section>
    </aside>
  );
}
