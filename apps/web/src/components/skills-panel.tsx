"use client";

import { useState } from "react";
import type { ResumeSkill } from "@careerpath/contracts";
import { strength, type Strength } from "@/lib/format";
import { Card, CardTitle, cx } from "./ui";

const KINDS = [
  ["technology", "Tools and technologies"],
  ["knowledge", "Knowledge"],
  ["skill", "Skills"],
] as const;

const DOT: Record<Strength, string> = {
  strong: "bg-emerald-500",
  medium: "bg-amber-500",
  weak: "bg-zinc-400",
};

const STRENGTH_HELP: Record<Strength, string> = {
  strong: "named in your resume and matched exactly",
  medium: "inferred from a sentence, or a looser match",
  weak: "a loose match; check it",
};

function SkillChip({
  skill,
  open,
  onToggle,
}: {
  skill: ResumeSkill;
  open: boolean;
  onToggle: () => void;
}) {
  const s = strength(skill);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      title={`${s}: ${STRENGTH_HELP[s]}`}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm transition-colors",
        open
          ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50"
          : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500",
      )}
    >
      <span className={cx("size-1.5 rounded-full", DOT[s])} />
      {skill.label ?? skill.mention}
    </button>
  );
}

function Evidence({ skill }: { skill: ResumeSkill }) {
  const s = strength(skill);
  return (
    <div className="mt-3 rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-800/60">
      <p className="text-zinc-500">
        <span className="font-medium text-zinc-800 dark:text-zinc-200">{skill.label}</span> · {s} (
        {STRENGTH_HELP[s]}) · from your {skill.section}
        {skill.mention.toLowerCase() !== skill.label?.toLowerCase() && (
          <> · written as “{skill.mention}”</>
        )}
      </p>
      <blockquote className="mt-2 border-l-2 border-indigo-400 pl-3 text-zinc-700 dark:text-zinc-300">
        {skill.evidence}
      </blockquote>
    </div>
  );
}

export function SkillsPanel({
  skills,
  unmatched,
}: {
  skills: ResumeSkill[];
  unmatched: ResumeSkill[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const keyOf = (s: ResumeSkill) => `${s.skillId ?? s.mention}`;

  return (
    <Card>
      <CardTitle
        aside={
          <span className="flex gap-3 text-xs text-zinc-500">
            {(Object.keys(DOT) as Strength[]).map((s) => (
              <span key={s} className="flex items-center gap-1">
                <span className={cx("size-1.5 rounded-full", DOT[s])} />
                {s}
              </span>
            ))}
          </span>
        }
      >
        {skills.length} skills found
      </CardTitle>
      <p className="-mt-2 mb-4 text-sm text-zinc-500">
        Click a skill to see the line of your resume it comes from.
      </p>
      <div className="space-y-5">
        {KINDS.map(([kind, title]) => {
          const list = skills
            .filter((s) => s.kind === kind)
            .sort((a, b) => b.confidence - a.confidence);
          if (list.length === 0) return null;
          const selected = list.find((s) => keyOf(s) === open);
          return (
            <div key={kind}>
              <h3 className="mb-2 text-sm font-medium">{title}</h3>
              <div className="flex flex-wrap gap-2">
                {list.map((s) => (
                  <SkillChip
                    key={keyOf(s)}
                    skill={s}
                    open={keyOf(s) === open}
                    onToggle={() => setOpen(keyOf(s) === open ? null : keyOf(s))}
                  />
                ))}
              </div>
              {selected && <Evidence skill={selected} />}
            </div>
          );
        })}
      </div>
      {unmatched.length > 0 && (
        <details className="mt-5 text-sm">
          <summary className="cursor-pointer text-zinc-500">
            {unmatched.length} mentions not in the skills database
          </summary>
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">
            {unmatched.map((u) => u.mention).join(", ")}
          </p>
        </details>
      )}
    </Card>
  );
}
