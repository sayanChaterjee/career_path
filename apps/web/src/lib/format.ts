import type { ResumeSkill, Seniority } from "@careerpath/contracts";

export const pct = (n: number) => `${Math.round(n * 100)}%`;

export type Strength = "strong" | "medium" | "weak";

export function strength(skill: Pick<ResumeSkill, "confidence">): Strength {
  if (skill.confidence >= 0.85) return "strong";
  if (skill.confidence >= 0.6) return "medium";
  return "weak";
}

export function seniorityText(s: Seniority | null | undefined): string | null {
  if (!s?.level) return null;
  const level = s.level[0]!.toUpperCase() + s.level.slice(1);
  return s.years !== null ? `${level} · ${s.years} years` : level;
}

export const FAMILY: Record<string, string> = {
  engineering: "Engineering",
  data: "Data",
  infrastructure: "Infrastructure",
  security: "Security",
  quality: "Quality",
  design_product: "Design and product",
  management: "Management",
};

export function relativeTime(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}
