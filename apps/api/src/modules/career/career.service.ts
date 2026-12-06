import type { Redis } from "ioredis";
import type {
  StartBasis,
  CareerPath,
  FitList,
  Gap,
  NextRoles,
  PathList,
  RoleDetail,
  RoleList,
  RoleSummary,
} from "@careerpath/contracts";
import { AppError } from "../../lib/errors";
import type { CareerRepository, Graph, RoleRow } from "./career.repository";
import {
  buildProfile,
  computeGap,
  fitScore,
  groupRequirements,
  seniorityAllows,
  type Profile,
} from "./gap";
import { rankNextRoles, rankPaths, type RawPath } from "./graph";

export type CareerSettings = {
  fitPrior: number;
  titleFitWeight: number;
  beta: number;
  lambda: number;
  transferCredit: number;
  maxHops: number;
  candidatePaths: number;
};

export const DEFAULT_CAREER_SETTINGS: CareerSettings = {
  fitPrior: 16,
  titleFitWeight: 2,
  beta: 0,
  lambda: 0.25,
  transferCredit: 0.5,
  maxHops: 4,
  candidatePaths: 12,
};

export type CareerServiceDeps = {
  repo: CareerRepository;
  cache?: Redis;
  groupLabel: (slug: string) => string;
  embed?: (texts: string[]) => Promise<number[][]>;
  settings?: Partial<CareerSettings>;
  cacheTtlSeconds?: number;
  versionTtlMs?: number;
};

type Loaded = Graph & {
  bySlug: Map<string, RoleRow>;
  byId: Map<number, RoleRow>;
  grouped: Map<number, ReturnType<typeof groupRequirements>>;
};

const summary = (r: RoleRow): RoleSummary => ({
  slug: r.slug,
  title: r.title,
  family: r.family,
  level: r.level,
  isEntryLevel: r.isEntryLevel,
});

export function createCareerService({
  repo,
  cache,
  groupLabel,
  embed,
  settings: overrides = {},
  cacheTtlSeconds = 3600,
  versionTtlMs = 60_000,
}: CareerServiceDeps) {
  const settings = { ...DEFAULT_CAREER_SETTINGS, ...overrides };
  let version: { value: number; at: number } | undefined;
  let loaded: Promise<Loaded> | undefined;
  let loadedVersion = -1;

  async function currentVersion(): Promise<number> {
    if (!version || Date.now() - version.at > versionTtlMs) {
      version = { value: await repo.graphVersion(), at: Date.now() };
    }
    return version.value;
  }

  async function graph(): Promise<Loaded> {
    const v = await currentVersion();
    if (!loaded || loadedVersion !== v) {
      loadedVersion = v;
      loaded = repo.loadGraph(v).then((g) => {
        const byRole = new Map<number, typeof g.requirements>();
        for (const r of g.requirements) byRole.set(r.roleId, [...(byRole.get(r.roleId) ?? []), r]);
        return {
          ...g,
          bySlug: new Map(g.roles.map((r) => [r.slug, r])),
          byId: new Map(g.roles.map((r) => [r.id, r])),
          grouped: new Map(
            g.roles.map((r) => [r.id, groupRequirements(byRole.get(r.id) ?? [], groupLabel)]),
          ),
        };
      });
      loaded.catch(() => {
        loaded = undefined;
      });
    }
    return loaded;
  }

  async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (cache) {
      try {
        const hit = await cache.get(key);
        if (hit) return JSON.parse(hit) as T;
      } catch {
        return load();
      }
    }
    const value = await load();
    if (cache) await cache.set(key, JSON.stringify(value), "EX", cacheTtlSeconds).catch(() => {});
    return value;
  }

  function roleOf(g: Loaded, slug: string): RoleRow {
    const role = g.bySlug.get(slug);
    if (!role) throw new AppError(404, "role_not_found", `No role "${slug}"`);
    return role;
  }

  function gapFor(g: Loaded, role: RoleRow, profile: Profile): Gap {
    return computeGap(summary(role), g.grouped.get(role.id)!, profile, settings);
  }

  function readinessAll(g: Loaded, profile: Profile): Map<number, number> {
    return new Map(g.roles.map((r) => [r.id, gapFor(g, r, profile).readiness]));
  }

  function fitAll(g: Loaded, profile: Profile): Map<number, number> {
    return new Map(g.roles.map((r) => [r.id, fitScore(gapFor(g, r, profile), settings.fitPrior)]));
  }

  const titleCache = new Map<string, Map<number, number>>();
  async function titleSimilarity(g: Loaded, title: string): Promise<Map<number, number>> {
    const key = `${g.version}:${title.toLowerCase()}`;
    let sims = titleCache.get(key);
    if (!sims) {
      const cleaned = title.replace(/\([^)]*\)/g, " ").trim() || title;
      const [vector] = await embed!([cleaned]);
      sims = await repo.titleSimilarity(vector!);
      if (titleCache.size > 500) titleCache.clear();
      titleCache.set(key, sims);
    }
    return sims;
  }

  async function startRole(
    g: Loaded,
    profile: Profile | undefined,
    slug: string | undefined,
  ): Promise<{ role: RoleRow; basis: StartBasis }> {
    if (slug) return { role: roleOf(g, slug), basis: "given" };
    if (!profile) throw new AppError(400, "invalid_request", "from is required");
    const fit = fitAll(g, profile);
    const sims = profile.title && embed ? await titleSimilarity(g, profile.title) : undefined;
    const score = (id: number) =>
      (sims?.get(id) ?? 0) + (sims ? settings.titleFitWeight : 1) * fit.get(id)!;
    const allowed = g.roles.filter((r) => seniorityAllows(profile.title, r));
    const role = [...(allowed.length > 0 ? allowed : g.roles)].sort(
      (a, b) => score(b.id) - score(a.id) || a.slug.localeCompare(b.slug),
    )[0]!;
    return { role, basis: sims ? "title" : "skills" };
  }

  async function rawPaths(g: Loaded, from: RoleRow, to: RoleRow): Promise<RawPath[]> {
    return cached(`career:paths:v${g.version}:${from.id}:${to.id}`, () =>
      repo.paths(from.id, to.id, settings.maxHops, settings.candidatePaths),
    );
  }

  return {
    settings,

    async roles(): Promise<RoleList> {
      const g = await graph();
      return { items: g.roles.map(summary) };
    },

    async role(slug: string): Promise<RoleDetail> {
      const g = await graph();
      const role = roleOf(g, slug);
      const { requirements, practices } = g.grouped.get(role.id)!;
      const next = g.edges
        .filter((e) => e.from === role.id)
        .sort((a, b) => b.strength - a.strength)
        .map((e) => ({ ...summary(g.byId.get(e.to)!), strength: e.strength }));
      return { ...summary(role), description: role.description, requirements, practices, next };
    },

    async profileFromSkills(skillIds: number[]): Promise<Profile> {
      const rows = await repo.profileRows(skillIds);
      return buildProfile(rows.skills, rows.ancestors);
    },

    async inferRole(profile: Profile) {
      const g = await graph();
      const { role, basis } = await startRole(g, profile, undefined);
      return { role: summary(role), basis };
    },

    async profileForResume(resumeId: string): Promise<Profile> {
      const v = await currentVersion();
      const rows = await cached(`career:profile:v${v}:${resumeId}`, async () => ({
        ...(await repo.profileRows(await repo.resumeSkillIds(resumeId))),
        title: await repo.latestTitle(resumeId),
      }));
      return { ...buildProfile(rows.skills, rows.ancestors), title: rows.title };
    },

    async gap(profile: Profile, slug: string): Promise<Gap> {
      const g = await graph();
      return gapFor(g, roleOf(g, slug), profile);
    },

    async fit(profile: Profile): Promise<FitList> {
      const g = await graph();
      const items = g.roles
        .map((r) => {
          const gap = gapFor(g, r, profile);
          return {
            ...summary(r),
            score: fitScore(gap, settings.fitPrior),
            readiness: gap.readiness,
            missingEssential: gap.essential.missing,
          };
        })
        .sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
      return { items };
    },

    async nextRoles(profile: Profile, fromSlug?: string, limit = 5): Promise<NextRoles> {
      const g = await graph();
      const { role: from, basis } = await startRole(g, profile, fromSlug);
      const ranked = rankNextRoles(
        from.id,
        g.roles.map((r) => r.id),
        g.edges,
        readinessAll(g, profile),
        settings.beta,
      );
      return {
        from: summary(from),
        inferred: !fromSlug,
        basis,
        items: ranked.slice(0, limit).map((s) => ({
          ...summary(g.byId.get(s.roleId)!),
          score: Math.round(s.score * 1000) / 1000,
          readiness: s.readiness,
          reach: Math.round(s.reach * 1000) / 1000,
          via: s.via === null ? null : g.byId.get(s.via)!.slug,
        })),
      };
    },

    async paths(
      fromSlug: string | undefined,
      toSlug: string,
      profile?: Profile,
      limit = 3,
    ): Promise<PathList> {
      const g = await graph();
      const to = roleOf(g, toSlug);
      const { role: from, basis } = await startRole(g, profile, fromSlug);
      if (from.id === to.id) {
        return { from: summary(from), to: summary(to), inferred: !fromSlug, basis, items: [] };
      }
      const readiness = profile ? readinessAll(g, profile) : undefined;
      const ranked = rankPaths(await rawPaths(g, from, to), readiness, settings.lambda);
      const items: CareerPath[] = ranked.slice(0, limit).map((p) => ({
        steps: p.roleIds.map((id, i) => ({
          ...summary(g.byId.get(id)!),
          strength: i === 0 ? null : p.strengths[i - 1]!,
          readiness: readiness && i > 0 ? readiness.get(id)! : null,
        })),
        hops: p.roleIds.length - 1,
        likelihood: Math.round(p.likelihood * 1000) / 1000,
        score: Math.round(p.score * 1000) / 1000,
      }));
      return { from: summary(from), to: summary(to), inferred: !fromSlug, basis, items };
    },
  };
}

export type CareerService = ReturnType<typeof createCareerService>;
