"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { CurrentRole, FitList, NextRoles, RoleList, type RoleSummary } from "@careerpath/contracts";
import { FAMILY, pct, seniorityText } from "@/lib/format";
import { useFetch } from "@/lib/use-live";
import { Badge, Card, CardTitle, Loading, Meter, Notice } from "./ui";

export function RoleSelect({
  value,
  onChange,
  label,
  exclude,
}: {
  value: string;
  onChange: (slug: string) => void;
  label: string;
  exclude?: string;
}) {
  const { data } = useFetch("/roles", RoleList);
  const groups = new Map<string, RoleSummary[]>();
  for (const r of data?.items ?? []) {
    if (r.slug === exclude) continue;
    const list = groups.get(r.family) ?? [];
    list.push(r);
    groups.set(r.family, list);
  }
  return (
    <label className="block text-sm">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      >
        <option value="">{label}</option>
        {[...groups].map(([family, roles]) => (
          <optgroup key={family} label={FAMILY[family] ?? family}>
            {roles
              .sort((a, b) => a.title.localeCompare(b.title))
              .map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.title}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

export function CurrentRoleCard({
  resumeId,
  chosen,
  onChoose,
}: {
  resumeId: string;
  chosen: string | null;
  onChoose: (slug: string | null) => void;
}) {
  const { data, error } = useFetch(`/resumes/${resumeId}/current-role`, CurrentRole);
  const roles = useFetch("/roles", RoleList).data;
  if (error) return <Notice tone="bad">{error}</Notice>;
  if (!data) return <Loading label="Working out your current role" />;

  const chosenRole = chosen ? roles?.items.find((r) => r.slug === chosen) : null;
  const shown = chosenRole ?? data.role;
  const seniority = seniorityText(data.seniority);
  const ask = !chosen && !data.confident;

  return (
    <Card>
      <CardTitle>Where you are now</CardTitle>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xl font-semibold">{shown.title}</p>
        {seniority && <Badge tone="accent">{seniority}</Badge>}
      </div>
      <p className="mt-1 text-sm text-zinc-500">
        {chosen
          ? "Chosen by you."
          : data.basis === "title"
            ? `From your latest job title${data.title ? `, “${data.title}”` : ""}, and your skills.`
            : "From your skills; your resume has no clear job title."}
      </p>

      {ask && (
        <div className="mt-4">
          <Notice tone="warn">Not sure about this one. Which is closest to what you do now?</Notice>
          <div className="mt-3 flex flex-wrap gap-2">
            {data.candidates.map((c) => (
              <button
                key={c.slug}
                type="button"
                onClick={() => onChoose(c.slug)}
                className="rounded-full border border-zinc-300 px-3 py-1 text-sm hover:border-indigo-500 hover:text-indigo-600 dark:border-zinc-700 dark:hover:text-indigo-400"
              >
                {c.title}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 flex items-center gap-2">
        <div className="flex-1">
          <RoleSelect
            label={ask ? "None of these? Pick any role" : "Not right? Pick your role"}
            value=""
            onChange={(slug) => onChoose(slug === data.role.slug ? null : slug)}
          />
        </div>
        {chosen && (
          <button
            type="button"
            onClick={() => onChoose(null)}
            className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            Reset
          </button>
        )}
      </div>
    </Card>
  );
}

function RoleRow({
  href,
  title,
  readiness,
  meta,
}: {
  href: string;
  title: string;
  readiness: number;
  meta?: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="group block rounded-lg px-3 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
            {title}
          </span>
          <span className="text-xs text-zinc-500 tabular-nums">{pct(readiness)} ready</span>
        </div>
        <div className="mt-1.5">
          <Meter value={readiness} tone={readiness >= 0.6 ? "good" : "accent"} />
        </div>
        {meta && <p className="mt-1 text-xs text-zinc-500">{meta}</p>}
      </Link>
    </li>
  );
}

export function Destinations({ resumeId, from }: { resumeId: string; from: string | null }) {
  const router = useRouter();
  const q = from ? `?from=${from}` : "";
  const next = useFetch(`/resumes/${resumeId}/next-roles${q}`, NextRoles);
  const fit = useFetch(`/resumes/${resumeId}/fit`, FitList);
  const roleHref = (slug: string) => `/resumes/${resumeId}/roles/${slug}${q}`;

  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>Common next moves</CardTitle>
        {next.error && <Notice tone="bad">{next.error}</Notice>}
        {!next.data && !next.error && <Loading />}
        {next.data && (
          <>
            <p className="-mt-2 mb-3 text-sm text-zinc-500">
              From {next.data.from.title}, ranked by how often people make the move. Readiness is
              how much of each role&apos;s essential skills you already have.
            </p>
            <ul className="-mx-3 space-y-1">
              {next.data.items.slice(0, 6).map((r) => (
                <RoleRow
                  key={r.slug}
                  href={roleHref(r.slug)}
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
        <CardTitle>Roles your skills fit best</CardTitle>
        {!fit.data && !fit.error && <Loading />}
        {fit.data && (
          <ul className="-mx-3 space-y-1">
            {fit.data.items.slice(0, 5).map((r) => (
              <RoleRow
                key={r.slug}
                href={roleHref(r.slug)}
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
        <CardTitle>Somewhere else in mind?</CardTitle>
        <RoleSelect
          label="Choose a target role"
          value=""
          onChange={(slug) => router.push(roleHref(slug))}
        />
      </Card>
    </div>
  );
}
