"use client";

import { ListChecks } from "lucide-react";
import { useState } from "react";
import type { Gap, GapItem, RequirementStatus } from "@careerpath/contracts";
import { Badge, type Tone } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Ring } from "@/components/ui/ring";
import { cx } from "@/lib/cx";
import { pct } from "@/lib/format";

const SECTIONS: {
  status: RequirementStatus;
  title: string;
  help: string;
  tone: Tone;
  bar: string;
}[] = [
  {
    status: "missing",
    title: "To learn",
    help: "Essential for the role and not on your resume.",
    tone: "bad",
    bar: "bg-rose-400",
  },
  {
    status: "transferable",
    title: "Close to what you know",
    help: "A similar skill from the same family; it counts for half.",
    tone: "warn",
    bar: "bg-amber-400",
  },
  {
    status: "met",
    title: "Already covered",
    help: "Shown by your resume, directly or through a more specific skill.",
    tone: "good",
    bar: "bg-emerald-400",
  },
];

function Requirement({ item, bar }: { item: GapItem; bar: string }) {
  const alternatives = item.options.length > 1;
  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">
          {item.group ? item.label[0]!.toUpperCase() + item.label.slice(1) : item.label}
          {alternatives && <span className="font-normal text-subtle"> · any one of</span>}
        </p>
        {alternatives && (
          <p
            className="mt-0.5 truncate text-xs text-subtle"
            title={item.options.map((o) => o.label).join(", ")}
          >
            {item.options
              .slice(0, 6)
              .map((o) => o.label)
              .join(", ")}
            {item.options.length > 6 && ` and ${item.options.length - 6} more`}
          </p>
        )}
        {item.evidence.length > 0 && item.status !== "missing" && (
          <p className="mt-0.5 text-xs text-subtle">
            {item.status === "met" ? "shown by" : "you have"}{" "}
            {item.evidence.map((e) => e.label).join(", ")}
          </p>
        )}
      </div>
      <div
        className="flex w-16 shrink-0 items-end gap-0.5 pt-1"
        title={`importance ${pct(item.importance)}`}
        aria-label={`importance ${pct(item.importance)}`}
      >
        {[0.2, 0.4, 0.6, 0.8, 1].map((t) => (
          <span
            key={t}
            className={cx(
              "flex-1 rounded-sm",
              item.importance >= t - 0.1 ? bar : "bg-white/[0.07]",
            )}
            style={{ height: `${4 + t * 10}px` }}
          />
        ))}
      </div>
    </li>
  );
}

export function GapView({ gap }: { gap: Gap }) {
  const [showOptional, setShowOptional] = useState(false);
  const items = gap.items.filter((i) => showOptional || i.relation === "essential");
  const { met, transferable, missing } = gap.essential;
  const total = Math.max(1, met + transferable + missing);

  return (
    <Card>
      <CardTitle
        icon={<ListChecks />}
        aside={
          <label className="flex cursor-pointer items-center gap-2 text-xs text-subtle select-none">
            <span className="relative inline-flex">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={showOptional}
                onChange={(e) => setShowOptional(e.target.checked)}
              />
              <span className="h-4 w-7 rounded-full bg-white/10 transition-colors peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-brand" />
              <span className="absolute top-0.5 left-0.5 size-3 rounded-full bg-white transition-transform peer-checked:translate-x-3" />
            </span>
            optional skills
          </label>
        }
      >
        Skill gap
      </CardTitle>

      <div className="flex flex-col items-center gap-6 sm:flex-row">
        <Ring value={gap.readiness} label="Readiness for this role" />
        <div className="w-full flex-1">
          <div className="flex h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <span
              className="bg-emerald-400 transition-all duration-700"
              style={{ width: `${(met / total) * 100}%` }}
            />
            <span
              className="bg-amber-400 transition-all duration-700"
              style={{ width: `${(transferable / total) * 100}%` }}
            />
            <span
              className="bg-rose-400/80 transition-all duration-700"
              style={{ width: `${(missing / total) * 100}%` }}
            />
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-center sm:text-left">
            {[
              ["Covered", met, "text-emerald-300"],
              ["Close", transferable, "text-amber-200"],
              ["To learn", missing, "text-rose-300"],
            ].map(([label, n, color]) => (
              <div key={label as string}>
                <dt className="text-[11px] tracking-wider text-subtle uppercase">{label}</dt>
                <dd className={cx("text-xl font-semibold tabular-nums", color as string)}>{n}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-subtle">
            Readiness weighs each essential skill by how important it is for the role. Bars show
            importance.
          </p>
        </div>
      </div>

      <div className="mt-6 space-y-6">
        {SECTIONS.map((section) => {
          const list = items
            .filter((i) => i.status === section.status)
            .sort((a, b) => b.importance - a.importance);
          if (list.length === 0) return null;
          return (
            <div key={section.status}>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold">{section.title}</h3>
                <Badge tone={section.tone}>{list.length}</Badge>
              </div>
              <p className="mt-0.5 text-xs text-subtle">{section.help}</p>
              <ul className="mt-1 divide-y divide-line">
                {list.map((i) => (
                  <Requirement key={i.key} item={i} bar={section.bar} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {gap.practices.length > 0 && (
        <details className="mt-6 border-t border-line pt-4 text-sm">
          <summary className="cursor-pointer text-subtle transition-colors hover:text-fg">
            {gap.practices.length} expected practices (not scored)
          </summary>
          <p className="mt-2 text-xs text-subtle">
            Abilities the role expects that resumes rarely state, such as debugging or reviewing
            code. They do not count towards readiness.
          </p>
          <p className="mt-2 leading-relaxed text-muted">
            {gap.practices.map((p) => p.label).join(", ")}
          </p>
        </details>
      )}
    </Card>
  );
}
