export type Edge = { from: number; to: number; strength: number; sources?: string[] };

export type Reach = { reach: number; via: number | null };

export function reachWithin2(from: number, edges: Edge[]): Map<number, Reach> {
  const out = new Map<number, Edge[]>();
  for (const e of edges) out.set(e.from, [...(out.get(e.from) ?? []), e]);
  const result = new Map<number, Reach>();
  const consider = (to: number, reach: number, via: number | null) => {
    if (to === from) return;
    const prev = result.get(to);
    if (!prev || reach > prev.reach) result.set(to, { reach, via });
  };
  for (const first of out.get(from) ?? []) {
    consider(first.to, first.strength, null);
    for (const second of out.get(first.to) ?? []) {
      consider(second.to, first.strength * second.strength, first.to);
    }
  }
  return result;
}

export type Scored = {
  roleId: number;
  score: number;
  reach: number;
  readiness: number;
  via: number | null;
};

export function rankNextRoles(
  from: number,
  roleIds: number[],
  edges: Edge[],
  readiness: Map<number, number>,
  beta: number,
): Scored[] {
  const reach = reachWithin2(from, edges);
  return roleIds
    .filter((id) => id !== from)
    .map((roleId) => {
      const r = reach.get(roleId);
      const ready = readiness.get(roleId) ?? 0;
      const graph = r?.reach ?? 0;
      return {
        roleId,
        score: graph * (1 + beta * ready),
        reach: graph,
        readiness: ready,
        via: r?.via ?? null,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score || b.readiness - a.readiness || b.reach - a.reach || a.roleId - b.roleId,
    );
}

export function jaccard(a: Set<number>, b: Set<number>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const x of a) if (b.has(x)) shared++;
  return shared / (a.size + b.size - shared);
}

export type RawPath = { roleIds: number[]; strengths: number[] };

export type RankedPath = RawPath & { likelihood: number; score: number };

export function rankPaths(
  paths: RawPath[],
  readiness: Map<number, number> | undefined,
  lambda: number,
): RankedPath[] {
  return paths
    .map((p) => {
      const cost = p.strengths.reduce((n, s) => n - Math.log(s), 0);
      const intermediate = p.roleIds.slice(1, -1);
      const effort = readiness
        ? intermediate.reduce((n, id) => n + (1 - (readiness.get(id) ?? 0)), 0)
        : 0;
      return {
        ...p,
        likelihood: p.strengths.reduce((n, s) => n * s, 1),
        score: cost + lambda * effort,
      };
    })
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.roleIds.length - b.roleIds.length ||
        a.roleIds.join(",").localeCompare(b.roleIds.join(",")),
    );
}
