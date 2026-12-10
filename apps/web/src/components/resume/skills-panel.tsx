"use client";

import { Quote } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useState } from "react";
import type { ResumeSkill } from "@careerpath/contracts";
import { Card, CardTitle } from "@/components/ui/card";
import { cx } from "@/lib/cx";
import { strength, type Strength } from "@/lib/format";

const KINDS = [
  ["technology", "Tools and technologies"],
  ["knowledge", "Knowledge"],
  ["skill", "Skills"],
] as const;

const DOT: Record<Strength, string> = {
  strong: "bg-emerald-400 shadow-[0_0_8px_rgb(52_211_153/0.8)]",
  medium: "bg-amber-400",
  weak: "bg-zinc-500",
};

const STRENGTH_HELP: Record<Strength, string> = {
  strong: "named in your resume and matched exactly",
  medium: "inferred from a sentence, or a looser match",
  weak: "a loose match; check it",
};

const keyOf = (s: ResumeSkill) => `${s.skillId ?? s.mention}`;

function Evidence({ skill }: { skill: ResumeSkill }) {
  const s = strength(skill);
  return (
    <m.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="overflow-hidden"
    >
      <div className="mt-3 rounded-xl border border-brand/20 bg-brand/[0.05] p-4 text-sm">
        <p className="text-xs text-subtle">
          <span className="font-medium text-fg">{skill.label}</span> · {s} ({STRENGTH_HELP[s]}) ·
          from your {skill.section}
          {skill.mention.toLowerCase() !== skill.label?.toLowerCase() && (
            <> · written as “{skill.mention}”</>
          )}
        </p>
        <blockquote className="mt-2.5 flex gap-2.5 leading-relaxed text-zinc-200">
          <Quote className="mt-0.5 size-4 shrink-0 text-brand" />
          {skill.evidence}
        </blockquote>
      </div>
    </m.div>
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

  return (
    <Card>
      <CardTitle
        aside={
          <span className="flex gap-3 text-[11px] text-subtle">
            {(Object.keys(DOT) as Strength[]).map((s) => (
              <span key={s} className="flex items-center gap-1.5">
                <span className={cx("size-1.5 rounded-full", DOT[s])} />
                {s}
              </span>
            ))}
          </span>
        }
      >
        {skills.length} skills found
      </CardTitle>
      <p className="-mt-2 mb-5 text-sm text-subtle">
        Click a skill to see the line of your resume it comes from.
      </p>
      <div className="space-y-6">
        {KINDS.map(([kind, title]) => {
          const list = skills
            .filter((s) => s.kind === kind)
            .sort((a, b) => b.confidence - a.confidence);
          if (list.length === 0) return null;
          const selected = list.find((s) => keyOf(s) === open);
          return (
            <div key={kind}>
              <h3 className="mb-2.5 text-sm font-medium text-muted">
                {title} <span className="text-subtle">· {list.length}</span>
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {list.map((skill, i) => {
                  const s = strength(skill);
                  const active = keyOf(skill) === open;
                  return (
                    <m.button
                      key={keyOf(skill)}
                      type="button"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: Math.min(i * 0.015, 0.4), duration: 0.3 }}
                      onClick={() => setOpen(active ? null : keyOf(skill))}
                      aria-expanded={active}
                      title={`${s}: ${STRENGTH_HELP[s]}`}
                      className={cx(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] transition-colors duration-200",
                        active
                          ? "border-brand/70 bg-brand/15 text-fg shadow-[0_0_20px_-4px_rgb(139_124_255/0.6)]"
                          : "border-line-strong bg-white/[0.02] text-zinc-300 hover:border-white/25 hover:bg-white/[0.05]",
                      )}
                    >
                      <span className={cx("size-1.5 rounded-full", DOT[s])} />
                      {skill.label ?? skill.mention}
                    </m.button>
                  );
                })}
              </div>
              <AnimatePresence initial={false}>
                {selected && <Evidence key={keyOf(selected)} skill={selected} />}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
      {unmatched.length > 0 && (
        <details className="group mt-6 border-t border-line pt-4 text-sm">
          <summary className="cursor-pointer text-subtle transition-colors hover:text-fg">
            {unmatched.length} mentions not in the skills database
          </summary>
          <p className="mt-2 leading-relaxed text-muted">
            {unmatched.map((u) => u.mention).join(", ")}
          </p>
        </details>
      )}
    </Card>
  );
}
