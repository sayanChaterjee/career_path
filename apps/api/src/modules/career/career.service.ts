import type { Redis } from "ioredis";
import type {
  StartBasis,
  CareerPath,
  CurrentRole,
  FitList,
  Gap,
  NextRoles,
  PathList,
  RoleDetail,
  RoleList,
  RoleSummary,
} from "@careerpath/contracts";
import { TransitionSource } from "@careerpath/contracts";
import { AppError } from "../../lib/errors";
import type { CareerRepository, Graph, RoleRow } from "./career.repository";
import {
  buildProfile,
  computeGap,
  fitOf,
  profileGroups,
  readinessOf,
  summarizeGap,
  type GapSummary,
  groupRequirements,
  seniorityAllows,
  type Profile,
} from "./gap";
import { rankNextRoles, rankPaths, type RawPath } from "./graph";
import { estimateSeniority } from "./seniority";

export type CareerSettings = {
  fitPrior: number;
  titleFitWeight: number;
  beta: number;
  lambda: number;
  transferCredit: number;
  maxHops: number;
  candidatePaths: number;
  confidentMargin: number;
};

export const DEFAULT_CAREER_SETTINGS: CareerSettings = {
  fitPrior: 8,
  titleFitWeight: 0.5,
  beta: 0.5,
  lambda: 0.25,
  transferCredit: 0.25,
  maxHops: 4,
  candidatePaths: 12,
  confidentMargin: 0.02,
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
  matching: Map<number, ReturnType<typeof groupRequirements>>;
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
          matching: new Map(
            g.roles.map((r) => [r.id, groupRequirements(byRole.get(r.id) ?? [], groupLabel, true)]),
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

  function summaries(
    g: Loaded,
    profile: Profile,
    by: Loaded["grouped"] = g.grouped,
  ): Map<number, GapSummary> {
    const groups = profileGroups(profile);
    return new Map(
      g.roles.map((r) => [
        r.id,
        summarizeGap(by.get(r.id)!, profile, settings.transferCredit, groups),
      ]),
    );
  }

  function readinessAll(g: Loaded, profile: Profile): Map<number, number> {
    return new Map([...summaries(g, profile)].map(([id, s]) => [id, readinessOf(s)]));
  }

  function fitAll(g: Loaded, profile: Profile): Map<number, number> {
    return new Map(
      [...summaries(g, profile, g.matching)].map(([id, s]) => [id, fitOf(s, settings.fitPrior)]),
    );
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

  type Start = {
    role: RoleRow;
    basis: StartBasis;
    confident: boolean;
    candidates: { role: RoleRow; score: number }[];
  };

  async function startRole(
    g: Loaded,
    profile: Profile | undefined,
    slug: string | undefined,
  ): Promise<Start> {
    if (slug) {
      const role = roleOf(g, slug);
      return { role, basis: "given", confident: true, candidates: [{ role, score: 1 }] };
    }
    if (!profile) throw new AppError(400, "invalid_request", "from is required");
    const fit = fitAll(g, profile);
    const sims = profile.title && embed ? await titleSimilarity(g, profile.title) : undefined;
    const score = (id: number) =>
      (sims?.get(id) ?? 0) + (sims ? settings.titleFitWeight : 1) * fit.get(id)!;
    const allowed = g.roles.filter((r) => seniorityAllows(profile.title, r));
    const ranked = [...(allowed.length > 0 ? allowed : g.roles)]
      .map((role) => ({ role, score: score(role.id) }))
      .sort((a, b) => b.score - a.score || a.role.slug.localeCompare(b.role.slug));
    const [top, second] = ranked;
    const margin = second ? top!.score - second.score : Infinity;
    return {
      role: top!.role,
      basis: sims ? "title" : "skills",
      confident: Boolean(sims) && margin >= settings.confidentMargin,
      candidates: ranked.slice(0, 5),
    };
  }

  async function rawPaths(g: Loaded, from: RoleRow, to: RoleRow): Promise<RawPath[]> {
    return cached(`career:paths:v${g.version}:${from.id}:${to.id}`, () =>
      repo.paths(from.id, to.id, settings.maxHops, settings.candidatePaths),
    );
  }

  return {
    settings,

    async moves(): Promise<Set<string>> {
      const g = await graph();
      return new Set(g.edges.map((e) => `${g.byId.get(e.from)!.slug}>${g.byId.get(e.to)!.slug}`));
    },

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

    async currentRole(profile: Profile): Promise<CurrentRole> {
      const g = await graph();
      const { role, basis, confident, candidates } = await startRole(g, profile, undefined);
      return {
        role: summary(role),
        basis,
        confident,
        title: profile.title ?? null,
        seniority: profile.seniority ?? { level: null, years: null, basis: "unknown" },
        candidates: candidates.map((c) => ({
          ...summary(c.role),
          score: Math.round(c.score * 1000) / 1000,
        })),
      };
    },

    async forgetResume(resumeId: string): Promise<void> {
      if (!cache) return;
      const v = await currentVersion();
      await cache.del(`career:profile:v${v}:p2:${resumeId}`).catch(() => undefined);
    },

    async profileForResume(resumeId: string): Promise<Profile> {
      const v = await currentVersion();
      const rows = await cached(`career:profile:v${v}:p2:${resumeId}`, async () => ({
        ...(await repo.profileRows(await repo.resumeSkillIds(resumeId))),
        title: await repo.latestTitle(resumeId),
        seniority: estimateSeniority(await repo.experiences(resumeId)),
      }));
      return {
        ...buildProfile(rows.skills, rows.ancestors),
        title: rows.title,
        seniority: rows.seniority,
      };
    },

    async gap(profile: Profile, slug: string): Promise<Gap> {
      const g = await graph();
      return gapFor(g, roleOf(g, slug), profile);
    },

    async fit(profile: Profile): Promise<FitList> {
      const g = await graph();
      const all = summaries(g, profile);
      const items = g.roles
        .map((r) => {
          const s = all.get(r.id)!;
          return {
            ...summary(r),
            score: fitOf(s, settings.fitPrior),
            readiness: readinessOf(s),
            missingEssential: s.missing,
          };
        })
        .sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
      return { items };
    },

    async nextRoles(profile: Profile, fromSlug?: string, limit = 5): Promise<NextRoles> {
      const g = await graph();
      const { role: from, basis, confident } = await startRole(g, profile, fromSlug);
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
        confident,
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
      const { role: from, basis, confident } = await startRole(g, profile, fromSlug);
      const head = { from: summary(from), to: summary(to), inferred: !fromSlug, basis, confident };
      if (from.id === to.id) return { ...head, items: [] };
      const readiness = profile ? readinessAll(g, profile) : undefined;
      const ranked = rankPaths(await rawPaths(g, from, to), readiness, settings.lambda);
      const sourcesOf = new Map(g.edges.map((e) => [`${e.from}>${e.to}`, e.sources ?? []]));
      const items: CareerPath[] = ranked.slice(0, limit).map((p) => ({
        steps: p.roleIds.map((id, i) => ({
          ...summary(g.byId.get(id)!),
          strength: i === 0 ? null : p.strengths[i - 1]!,
          readiness: readiness && i > 0 ? readiness.get(id)! : null,
          sources:
            i === 0 ? [] : (sourcesOf.get(`${p.roleIds[i - 1]}>${id}`) ?? []).filter(isSource),
        })),
        hops: p.roleIds.length - 1,
        likelihood: Math.round(p.likelihood * 1000) / 1000,
        score: Math.round(p.score * 1000) / 1000,
      }));
      return { ...head, items };
    },
  };
}

const isSource = (s: string): s is TransitionSource =>
  (TransitionSource.options as readonly string[]).includes(s);

export type CareerService = ReturnType<typeof createCareerService>;
