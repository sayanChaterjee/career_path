"use client";

import { useRef, useState } from "react";
import type { ResumeSkill, ResumeView } from "@careerpath/contracts";
import { InView } from "@/components/fx/in-view";
import { step } from "@/components/ui/mark";
import { Sheet } from "@/components/ui/sheet";
import { cx } from "@/lib/cx";
import { monthText, strength, type Strength } from "@/lib/format";
import { proofSections, skillKey, type ProofLine } from "@/lib/proof";

const STRENGTH_HELP: Record<Strength, string> = {
  strong: "Strong proof: named in your resume and matched exactly",
  medium: "Medium proof: inferred from a sentence, or a looser match",
  weak: "Weak proof: a loose match, so check it",
};

const KINDS = [
  ["technology", "Tools"],
  ["knowledge", "Knowledge"],
  ["skill", "Skills"],
] as const;

export function Proof({ resume }: { resume: ResumeView }) {
  const [open, setOpen] = useState<string | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const { skills, unmatched, experiences } = resume;
  const sections = proofSections(skills, experiences.length > 0);

  const show = (key: string) => {
    setOpen(key);
    sheet.current
      ?.querySelector(`[data-proves~="${CSS.escape(key)}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <>
      <Sheet ref={sheet} className="px-5 pt-6 pb-8 sm:px-12 sm:pt-8 sm:pb-12">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line pb-4">
          <h2 className="text-xl">
            {skills.length} {skills.length === 1 ? "skill" : "skills"}, each with its proof
          </h2>
          {skills.length > 0 && (
            <p className="text-[15px] text-subtle">Select a mark to see the skill</p>
          )}
        </div>
        {sections.map((section) => (
          <InView key={section.name} className="pt-7">
            <h3 className="font-doc text-xl leading-snug font-semibold">{section.title}</h3>
            {section.name === "experience" && experiences.length > 0 && (
              <ul className="mt-2 mb-4 space-y-1 font-doc">
                {experiences.map((e) => (
                  <li key={e.position} className="flex flex-wrap justify-between gap-x-6">
                    <span>
                      {e.title}
                      {e.organization && <span className="text-muted">, {e.organization}</span>}
                    </span>
                    <span className="text-subtle">
                      {[monthText(e.startDate), e.isCurrent ? "now" : monthText(e.endDate)]
                        .filter(Boolean)
                        .join(" to ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {section.lines.map((line) => (
              <Line key={line.text} line={line} open={open} onOpen={setOpen} />
            ))}
          </InView>
        ))}
      </Sheet>

      <section className="mt-10">
        <h2 className="text-xl">All skills</h2>
        <div className="mt-4 border-b border-line">
          {KINDS.map(([kind, title]) => {
            const list = skills
              .filter((s) => s.kind === kind || (kind === "skill" && s.kind === null))
              .sort((a, b) => b.confidence - a.confidence);
            if (list.length === 0) return null;
            return (
              <div
                key={kind}
                className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line py-3.5"
              >
                <h3 className="basis-[8rem] py-1 text-[15px] font-normal text-subtle">{title}</h3>
                <ul className="flex min-w-0 flex-[1_1_16rem] flex-wrap gap-x-1">
                  {list.map((s) => {
                    const key = skillKey(s);
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          aria-pressed={open === key}
                          onClick={() => show(key)}
                          className={cx(
                            "min-h-8 rounded-md px-1.5 text-left transition-colors hover:bg-elevated",
                            open === key && "bg-elevated font-medium",
                          )}
                        >
                          {s.label ?? s.mention}
                          {strength(s) === "weak" && <span className="text-subtle"> (weak)</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        {unmatched.length > 0 && (
          <details className="mt-2">
            <summary className="min-h-11 cursor-pointer py-2.5 text-[15px] text-muted transition-colors hover:text-fg">
              {unmatched.length} {unmatched.length === 1 ? "mention" : "mentions"} not in the skills
              database
            </summary>
            <p className="text-muted">{unmatched.map((u) => u.mention).join(", ")}</p>
          </details>
        )}
      </section>
    </>
  );
}

function Line({
  line,
  open,
  onOpen,
}: {
  line: ProofLine;
  open: string | null;
  onOpen: (key: string | null) => void;
}) {
  const chosen = [...line.skills, ...line.parts.flatMap((p) => (p.mark ? [p.mark] : []))].find(
    (s) => skillKey(s) === open,
  );
  const unplaced = line.skills.filter((s) => !line.parts.some((p) => p.mark === s));
  const toggle = (s: ResumeSkill) => onOpen(open === skillKey(s) ? null : skillKey(s));
  return (
    <div className="mt-3" data-proves={line.skills.map(skillKey).join(" ")}>
      <p className="font-doc text-lg leading-[1.65] break-words">
        {line.parts.map((p, i) =>
          p.mark ? (
            <button
              key={i}
              type="button"
              aria-pressed={chosen === p.mark}
              aria-label={`${p.text}: proves ${p.mark.label ?? p.mark.mention}`}
              onClick={() => toggle(p.mark!)}
              style={step(p.order)}
              className={cx(
                "marked in-sweep max-w-full cursor-pointer text-left leading-[1.35] transition-shadow hover:shadow-[0_0_0_2px_var(--fg)]",
                chosen === p.mark && "shadow-[0_0_0_2px_var(--fg)]",
              )}
            >
              {p.text}
            </button>
          ) : (
            p.text
          ),
        )}
      </p>
      {unplaced.length > 0 && (
        <p className="mt-1 text-[15px] text-subtle">
          This line also shows{" "}
          {unplaced.map((s, i) => (
            <span key={skillKey(s)}>
              {i > 0 && ", "}
              <button
                type="button"
                aria-pressed={chosen === s}
                onClick={() => toggle(s)}
                className="rounded-sm text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
              >
                {s.label ?? s.mention}
              </button>
            </span>
          ))}
        </p>
      )}
      <div aria-live="polite">
        {chosen && (
          <div
            key={skillKey(chosen)}
            className="now-rise mt-2 mb-4 rounded-lg bg-elevated px-4 py-3 text-[15px]"
          >
            <p className="font-medium">{chosen.label ?? chosen.mention}</p>
            <p className="text-muted">
              {STRENGTH_HELP[strength(chosen)]}
              {chosen.mention.toLowerCase() !== chosen.label?.toLowerCase() &&
                `. Written as “${chosen.mention}”`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
