import type { ResumeSkill } from "@careerpath/contracts";
import { segments, type Segment } from "./marks";

export type ProofLine = {
  text: string;
  skills: ResumeSkill[];
  parts: (Segment<ResumeSkill> & { order: number })[];
};

const SECTIONS: [string, string][] = [
  ["experience", "Experience"],
  ["projects", "Projects"],
  ["skills", "Skills"],
  ["summary", "Summary"],
  ["education", "Education"],
  ["certifications", "Certifications"],
  ["other", "Elsewhere"],
];

export const skillKey = (s: ResumeSkill) =>
  s.skillId === null ? `m-${s.mention.replace(/\s+/g, "-")}` : `s-${s.skillId}`;

export function proofSections(skills: ResumeSkill[], hasJobs: boolean) {
  const matched = skills.filter((s) => s.skillId !== null);
  const bySection = new Map<string, ResumeSkill[]>();
  for (const s of skills) {
    const name = SECTIONS.some(([known]) => known === s.section) ? s.section : "other";
    bySection.set(name, [...(bySection.get(name) ?? []), s]);
  }
  return SECTIONS.filter(([name]) => bySection.has(name) || (name === "experience" && hasJobs)).map(
    ([name, title]) => ({ name, title, lines: proofLines(bySection.get(name) ?? [], matched) }),
  );
}

function proofLines(skills: ResumeSkill[], all: ResumeSkill[]): ProofLine[] {
  const lines: { text: string; start: number; skills: ResumeSkill[] }[] = [];
  for (const s of [...skills].sort((a, b) => b.evidence.length - a.evidence.length)) {
    const line = lines.find((l) => l.text.includes(s.evidence));
    if (line) line.skills.push(s);
    else lines.push({ text: s.evidence, start: s.evidenceStart ?? Number.MAX_VALUE, skills: [s] });
  }
  let order = 0;
  return lines
    .sort((a, b) => a.start - b.start)
    .map((line) => ({
      text: line.text,
      skills: line.skills,
      parts: segments(line.text, [
        ...line.skills.map((s) => ({ phrase: s.mention, mark: s })),
        ...all
          .filter((s) => !line.skills.includes(s))
          .flatMap((s) =>
            [...new Set([s.mention, s.label ?? ""].flatMap((n) => [n, n.replace(/\.js$/i, "")]))]
              .filter((phrase) => phrase.length > 1 && !/^[\p{Ll}\s-]+$/u.test(phrase))
              .map((phrase) => ({ phrase, mark: s, exact: true })),
          ),
      ]).map((p) => ({ ...p, order: p.mark ? Math.min(order++, 14) : 0 })),
    }));
}
