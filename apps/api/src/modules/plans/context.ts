import type { CurrentRole, Gap, PathList, PlanBody, RoleSummary } from "@careerpath/contracts";
import type { CareerService } from "../career/career.service";
import type { Profile } from "../career/gap";

export type PlanInput = {
  from?: string;
  target: string;
  weeks: number;
  hoursPerWeek: number;
  revision?: { message: string; previous: PlanBody };
};

export type PlanContext = {
  input: PlanInput;
  profile: Profile;
  current: CurrentRole;
  from: RoleSummary;
  target: RoleSummary;
  paths: PathList;
  moves: Set<string>;
  roles: Map<string, RoleSummary>;
  gap: (slug: string) => Promise<Gap>;
};

export type Scope = {
  allowed: Map<number, { label: string; role: string; transferable: boolean }>;
  known: Set<number>;
  required: { key: string; label: string; options: number[]; importance: number }[];
};

const summary = (r: RoleSummary): RoleSummary => ({
  slug: r.slug,
  title: r.title,
  family: r.family,
  level: r.level,
  isEntryLevel: r.isEntryLevel,
});

export async function buildContext(
  career: CareerService,
  profile: Profile,
  input: PlanInput,
): Promise<PlanContext> {
  const target = summary(await career.role(input.target));
  const current = await career.currentRole(profile);
  const from = input.from ? summary(await career.role(input.from)) : current.role;
  const paths = await career.paths(from.slug, target.slug, profile);
  const moves = await career.moves();
  const roles = new Map((await career.roles()).items.map((r) => [r.slug, r]));
  const gaps = new Map<string, Promise<Gap>>();
  const gap = (slug: string) => {
    let g = gaps.get(slug);
    if (!g) {
      g = career.gap(profile, slug);
      gaps.set(slug, g);
    }
    return g;
  };
  return { input, profile, current, from, target, paths, moves, roles, gap };
}

export function pathRoles(ctx: PlanContext): string[] {
  const slugs = new Set<string>([ctx.target.slug]);
  for (const p of ctx.paths.items) for (const s of p.steps.slice(1)) slugs.add(s.slug);
  return [...slugs];
}

export async function buildScope(ctx: PlanContext): Promise<Scope> {
  const allowed: Scope["allowed"] = new Map();
  const known = new Set<number>(ctx.profile.skills.keys());
  for (const slug of pathRoles(ctx)) {
    const gap = await ctx.gap(slug);
    for (const item of gap.items) {
      for (const o of item.options) {
        if (item.status === "met") known.add(o.skillId);
        else if (item.relation === "essential" && !allowed.has(o.skillId))
          allowed.set(o.skillId, {
            label: o.label,
            role: slug,
            transferable: item.status === "transferable",
          });
      }
    }
  }
  for (const id of known) allowed.delete(id);
  const target = await ctx.gap(ctx.target.slug);
  const required = target.items
    .filter((i) => i.relation === "essential" && i.status !== "met")
    .map((i) => ({
      key: i.key,
      label: i.label,
      options: i.options.map((o) => o.skillId).filter((id) => allowed.has(id)),
      importance: i.importance,
    }))
    .filter((r) => r.options.length > 0);
  return { allowed, known, required };
}
