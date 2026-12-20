"use client";

import { useState } from "react";
import type { Gap, GapItem, RequirementStatus } from "@careerpath/contracts";
import { InView } from "@/components/fx/in-view";
import { step } from "@/components/ui/mark";
import { cx } from "@/lib/cx";
import { importanceText } from "@/lib/format";

const SECTIONS: { status: RequirementStatus; title: string; help: string; mark: string }[] = [
  {
    status: "missing",
    title: "To learn",
    help: "Needed for the role and not on your resume",
    mark: "marked-none",
  },
  {
    status: "transferable",
    title: "Close to what you know",
    help: "A similar skill from the same family, which counts for half",
    mark: "marked-half in-sweep",
  },
  {
    status: "met",
    title: "Already covered",
    help: "Shown by your resume, directly or through a more specific skill",
    mark: "marked in-sweep",
  },
];

function Requirement({ item, mark, i }: { item: GapItem; mark: string; i: number }) {
  const label = item.group ? item.label[0]!.toUpperCase() + item.label.slice(1) : item.label;
  const options = item.options.slice(0, 6).map((o) => o.label);
  const more = item.options.length - options.length;
  return (
    <li
      className="in-rise flex items-baseline justify-between gap-4 border-t border-line py-3"
      style={step(Math.min(i, 8))}
    >
      <div className="min-w-0">
        <p className="text-lg leading-relaxed">
          <span className={mark} style={step(Math.min(i, 8))}>
            {label}
          </span>
        </p>
        {item.evidence.length > 0 && item.status !== "missing" && (
          <p className="mt-0.5 text-[15px] text-subtle">
            {item.status === "met" ? "Shown by" : "You have"}{" "}
            {item.evidence.map((e) => e.label).join(", ")}
          </p>
        )}
        {item.options.length > 1 && item.status !== "met" && (
          <p className="mt-0.5 text-[15px] text-subtle">
            Any one of {options.join(", ")}
            {more > 0 && ` and ${more} more`}
          </p>
        )}
      </div>
      <span className="shrink-0 text-[15px] text-subtle">
        {item.relation === "optional" ? "Optional" : importanceText(item.importance)}
      </span>
    </li>
  );
}

export function GapView({ gap }: { gap: Gap }) {
  const [showOptional, setShowOptional] = useState(false);
  const items = gap.items.filter((i) => showOptional || i.relation === "essential");
  const hasOptional = gap.items.some((i) => i.relation === "optional");

  return (
    <section>
      <div className="flex min-h-11 items-center justify-between gap-4">
        <h2 className="text-xl sm:text-2xl">Skills this role needs</h2>
        {hasOptional && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[15px] whitespace-nowrap text-muted">
            <input
              type="checkbox"
              className="size-[18px] accent-fg"
              checked={showOptional}
              onChange={(e) => setShowOptional(e.target.checked)}
            />
            Show optional
          </label>
        )}
      </div>

      {SECTIONS.map((section, i) => {
        const list = items
          .filter((item) => item.status === section.status)
          .sort((a, b) => b.importance - a.importance);
        if (list.length === 0) return null;
        return (
          <InView key={section.status} className={cx(i === 0 ? "mt-4" : "mt-9")}>
            <h3 className="text-lg">
              {section.title}{" "}
              <span className="font-normal text-subtle tabular-nums">{list.length}</span>
            </h3>
            <p className="mb-3 text-[15px] text-subtle">{section.help}</p>
            <ul className="border-b border-line">
              {list.map((item, n) => (
                <Requirement key={item.key} item={item} mark={section.mark} i={n} />
              ))}
            </ul>
          </InView>
        );
      })}

      {gap.practices.length > 0 && (
        <details className="mt-6">
          <summary className="min-h-11 cursor-pointer py-2.5 text-[15px] text-muted transition-colors hover:text-fg">
            {gap.practices.length} expected practices, not scored
          </summary>
          <p className="text-[15px] text-subtle">
            Abilities the role expects that resumes rarely state, such as debugging or reviewing
            code. They do not count towards readiness.
          </p>
          <p className="mt-2 text-muted">{gap.practices.map((p) => p.label).join(", ")}</p>
        </details>
      )}
    </section>
  );
}
