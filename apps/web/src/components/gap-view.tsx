"use client";

import { useState } from "react";
import type { Gap, GapItem, RequirementStatus } from "@careerpath/contracts";
import { pct } from "@/lib/format";
import { Badge, Card, CardTitle, Meter, cx, type Tone } from "./ui";

const SECTIONS: { status: RequirementStatus; title: string; help: string; tone: Tone }[] = [
  {
    status: "missing",
    title: "To learn",
    help: "Essential for the role and not on your resume.",
    tone: "bad",
  },
  {
    status: "transferable",
    title: "Close to what you know",
    help: "You have a similar skill from the same family; it counts for half.",
    tone: "warn",
  },
  {
    status: "met",
    title: "Already covered",
    help: "Shown by your resume, directly or through a more specific skill.",
    tone: "good",
  },
];

function Requirement({ item }: { item: GapItem }) {
  const alternatives = item.options.length > 1;
  return (
    <li className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {item.group ? item.label[0]!.toUpperCase() + item.label.slice(1) : item.label}
            {alternatives && <span className="font-normal text-zinc-500"> · any one of</span>}
          </p>
          {alternatives && (
            <p
              className="mt-0.5 truncate text-xs text-zinc-500"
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
            <p className="mt-0.5 text-xs text-zinc-500">
              {item.status === "met" ? "shown by" : "you have"}{" "}
              {item.evidence.map((e) => e.label).join(", ")}
            </p>
          )}
        </div>
        <div className="w-20 shrink-0 pt-1" title={`importance ${pct(item.importance)}`}>
          <Meter value={item.importance} tone="neutral" />
        </div>
      </div>
    </li>
  );
}

export function GapView({ gap }: { gap: Gap }) {
  const [showOptional, setShowOptional] = useState(false);
  const items = gap.items.filter((i) => showOptional || i.relation === "essential");
  const { met, transferable, missing } = gap.essential;

  return (
    <Card>
      <CardTitle
        aside={
          <label className="flex items-center gap-2 text-xs text-zinc-500">
            <input
              type="checkbox"
              checked={showOptional}
              onChange={(e) => setShowOptional(e.target.checked)}
            />
            include optional skills
          </label>
        }
      >
        Skill gap
      </CardTitle>
      <div className="mb-5">
        <div className="flex items-baseline justify-between">
          <p className="text-2xl font-semibold">{pct(gap.readiness)} ready</p>
          <p className="text-sm text-zinc-500">
            {met} covered · {transferable} close · {missing} to learn
          </p>
        </div>
        <div className="mt-2">
          <Meter value={gap.readiness} tone={gap.readiness >= 0.6 ? "good" : "accent"} />
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          Readiness weighs each essential skill by how important it is for the role. Bars on the
          right show importance.
        </p>
      </div>
      <div className="space-y-5">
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
              <p className="text-xs text-zinc-500">{section.help}</p>
              <ul className={cx("divide-y divide-zinc-100 dark:divide-zinc-800")}>
                {list.map((i) => (
                  <Requirement key={i.key} item={i} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {gap.practices.length > 0 && (
        <details className="mt-5 text-sm">
          <summary className="cursor-pointer text-zinc-500">
            {gap.practices.length} expected practices (not scored)
          </summary>
          <p className="mt-2 text-xs text-zinc-500">
            Abilities the role expects that resumes rarely state, such as debugging or reviewing
            code. They do not count towards readiness.
          </p>
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">
            {gap.practices.map((p) => p.label).join(", ")}
          </p>
        </details>
      )}
    </Card>
  );
}
