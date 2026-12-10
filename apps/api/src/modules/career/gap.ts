import type {
  Gap,
  GapItem,
  Requirement,
  RoleSummary,
  Seniority,
  SkillRef,
} from "@careerpath/contracts";

export type RequirementRow = {
  roleId: number;
  skillId: number;
  label: string;
  kind: "skill" | "knowledge" | "technology";
  relation: "essential" | "optional";
  importance: number;
  sources: string[];
  group: string | null;
  concrete?: boolean;
};

export type Profile = {
  skills: Map<number, { label: string; group: string | null }>;
  covers: Map<number, number[]>;
  title?: string | null;
  seniority?: Seniority;
};

export type GapOptions = { transferCredit: number; groupLabel: (slug: string) => string };

export function isPractice(
  r: Pick<RequirementRow, "kind" | "sources" | "concrete">,
  scoreTopics = false,
): boolean {
  if (r.sources.length !== 1 || r.sources[0] !== "esco") return false;
  if (r.kind === "skill") return true;
  return !scoreTopics && r.kind === "knowledge" && !r.concrete;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export function groupRequirements(
  rows: RequirementRow[],
  groupLabel: (slug: string) => string,
  scoreTopics = false,
): { requirements: Requirement[]; practices: (SkillRef & { importance: number })[] } {
  const units = new Map<string, RequirementRow[]>();
  const practices: (SkillRef & { importance: number })[] = [];
  for (const r of rows) {
    if (isPractice(r, scoreTopics)) {
      practices.push({ skillId: r.skillId, label: r.label, importance: round(r.importance) });
      continue;
    }
    const key = r.group ? `group:${r.group}` : `skill:${r.skillId}`;
    units.set(key, [...(units.get(key) ?? []), r]);
  }

  const requirements = [...units].map(([key, members]): Requirement => {
    const sorted = [...members].sort(
      (a, b) =>
        Number(b.relation === "essential") - Number(a.relation === "essential") ||
        b.importance - a.importance ||
        a.label.localeCompare(b.label),
    );
    const top = sorted[0]!;
    const group = top.group;
    return {
      key,
      label: group && sorted.length > 1 ? groupLabel(group) : top.label,
      group,
      relation: top.relation,
      importance: round(top.importance),
      options: sorted.map((m) => ({ skillId: m.skillId, label: m.label })),
    };
  });
  requirements.sort(
    (a, b) =>
      Number(b.relation === "essential") - Number(a.relation === "essential") ||
      b.importance - a.importance ||
      a.label.localeCompare(b.label),
  );
  practices.sort((a, b) => b.importance - a.importance || a.label.localeCompare(b.label));
  return { requirements, practices };
}

function assess(req: Requirement, profile: Profile, transferCredit: number): GapItem {
  const evidence = new Map<number, string>();
  for (const option of req.options) {
    for (const id of profile.covers.get(option.skillId) ?? []) {
      evidence.set(id, profile.skills.get(id)?.label ?? option.label);
    }
  }
  if (evidence.size > 0) {
    return { ...req, status: "met", credit: 1, evidence: refs(evidence) };
  }
  if (req.group) {
    for (const [id, skill] of profile.skills) {
      if (skill.group === req.group) evidence.set(id, skill.label);
    }
    if (evidence.size > 0) {
      return { ...req, status: "transferable", credit: transferCredit, evidence: refs(evidence) };
    }
  }
  return { ...req, status: "missing", credit: 0, evidence: [] };
}

function refs(map: Map<number, string>): SkillRef[] {
  return [...map]
    .map(([skillId, label]) => ({ skillId, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function computeGap(
  role: RoleSummary,
  grouped: ReturnType<typeof groupRequirements>,
  profile: Profile,
  { transferCredit }: Pick<GapOptions, "transferCredit">,
): Gap {
  const items = grouped.requirements.map((r) => assess(r, profile, transferCredit));
  const essential = items.filter((i) => i.relation === "essential");
  const total = essential.reduce((n, i) => n + i.importance, 0);
  const earned = essential.reduce((n, i) => n + i.importance * i.credit, 0);
  return {
    role,
    readiness: total === 0 ? 0 : round(earned / total),
    essential: {
      met: essential.filter((i) => i.status === "met").length,
      transferable: essential.filter((i) => i.status === "transferable").length,
      missing: essential.filter((i) => i.status === "missing").length,
    },
    items,
    practices: grouped.practices.map((p) => ({ ...p, evidenced: profile.covers.has(p.skillId) })),
  };
}

export type GapSummary = { total: number; earned: number; missing: number };

export function profileGroups(profile: Profile): Set<string> {
  const groups = new Set<string>();
  for (const skill of profile.skills.values()) if (skill.group) groups.add(skill.group);
  return groups;
}

export function summarizeGap(
  grouped: ReturnType<typeof groupRequirements>,
  profile: Profile,
  transferCredit: number,
  groups: Set<string> = profileGroups(profile),
): GapSummary {
  let total = 0;
  let earned = 0;
  let missing = 0;
  for (const req of grouped.requirements) {
    if (req.relation !== "essential") continue;
    total += req.importance;
    if (req.options.some((o) => profile.covers.has(o.skillId))) earned += req.importance;
    else if (req.group && groups.has(req.group)) earned += req.importance * transferCredit;
    else missing += 1;
  }
  return { total, earned, missing };
}

export function readinessOf({ total, earned }: GapSummary): number {
  return total === 0 ? 0 : round(earned / total);
}

export function fitOf({ total, earned }: GapSummary, prior: number): number {
  return total + prior === 0 ? 0 : round(earned / (total + prior));
}

export function buildProfile(
  skills: { skillId: number; label: string; group: string | null }[],
  ancestors: { skillId: number; ancestorId: number }[],
): Profile {
  const own = new Map(skills.map((s) => [s.skillId, { label: s.label, group: s.group }]));
  const covers = new Map<number, number[]>();
  const add = (target: number, source: number) => {
    const list = covers.get(target) ?? [];
    if (!list.includes(source)) list.push(source);
    covers.set(target, list);
  };
  for (const id of own.keys()) add(id, id);
  for (const a of ancestors) if (own.has(a.skillId)) add(a.ancestorId, a.skillId);
  return { skills: own, covers };
}

export function fitScore(gap: Gap, prior: number): number {
  const essential = gap.items.filter((i) => i.relation === "essential");
  const total = essential.reduce((n, i) => n + i.importance, 0);
  const earned = essential.reduce((n, i) => n + i.importance * i.credit, 0);
  return total + prior === 0 ? 0 : round(earned / (total + prior));
}

const SENIOR = /\b(senior|sr\.?|lead|principal|staff|head|chief|director|manager)\b/i;
const JUNIOR = /\b(junior|jr\.?|graduate|intern|internship|trainee|apprentice|entry[- ]level)\b/i;

export function seniorityAllows(
  title: string | null | undefined,
  role: { title: string; level: number },
): boolean {
  if (!title) return true;
  if (SENIOR.test(title) && JUNIOR.test(role.title)) return false;
  if (JUNIOR.test(title) && role.level >= 3) return false;
  return true;
}
