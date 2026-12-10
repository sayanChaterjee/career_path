"use client";

import { useQuery } from "@tanstack/react-query";
import type { RoleSummary } from "@careerpath/contracts";
import { Select } from "@/components/ui/select";
import { FAMILY } from "@/lib/format";
import { queries } from "@/lib/queries";

export function RoleSelect({
  onChange,
  label,
  exclude,
  className,
}: {
  onChange: (slug: string) => void;
  label: string;
  exclude?: string;
  className?: string;
}) {
  const { data } = useQuery(queries.roles());
  const groups = new Map<string, RoleSummary[]>();
  for (const r of data?.items ?? []) {
    if (r.slug === exclude) continue;
    const list = groups.get(r.family) ?? [];
    list.push(r);
    groups.set(r.family, list);
  }
  return (
    <Select
      aria-label={label}
      value=""
      className={className}
      onChange={(e) => e.target.value && onChange(e.target.value)}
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
    </Select>
  );
}
