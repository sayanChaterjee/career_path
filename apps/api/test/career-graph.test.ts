import { describe, expect, it } from "vitest";
import { jaccard, rankNextRoles, rankPaths, reachWithin2 } from "../src/modules/career/graph";

const edges = [
  { from: 1, to: 2, strength: 0.8 },
  { from: 1, to: 3, strength: 0.5 },
  { from: 2, to: 4, strength: 0.9 },
  { from: 3, to: 4, strength: 0.4 },
  { from: 4, to: 1, strength: 0.6 },
];

describe("reachWithin2", () => {
  it("keeps the strongest route to each role within two moves and never the start", () => {
    const reach = reachWithin2(1, edges);
    expect(reach.get(2)).toEqual({ reach: 0.8, via: null });
    expect(reach.get(4)!.reach).toBeCloseTo(0.72);
    expect(reach.get(4)!.via).toBe(2);
    expect(reach.has(1)).toBe(false);
  });
});

describe("rankNextRoles", () => {
  it("ranks by reach, lets readiness reorder when beta is positive, and orders unreachable roles by readiness", () => {
    const readiness = new Map([
      [2, 0.1],
      [3, 0.9],
      [4, 0],
      [5, 0.6],
      [6, 0.2],
    ]);
    const ids = [1, 2, 3, 4, 5, 6];
    expect(rankNextRoles(1, ids, edges, readiness, 0).map((s) => s.roleId)).toEqual([
      2, 4, 3, 5, 6,
    ]);
    expect(rankNextRoles(1, ids, edges, readiness, 1).map((s) => s.roleId)).toEqual([
      3, 2, 4, 5, 6,
    ]);
  });
});

describe("jaccard", () => {
  it("is shared over union", () => {
    expect(jaccard(new Set([1, 2, 3]), new Set([2, 3, 4]))).toBe(0.5);
    expect(jaccard(new Set(), new Set())).toBe(0);
  });
});

describe("rankPaths", () => {
  const paths = [
    { roleIds: [1, 2, 4], strengths: [0.8, 0.9] },
    { roleIds: [1, 3, 4], strengths: [0.5, 0.4] },
  ];

  it("prefers the most likely path without a profile", () => {
    const ranked = rankPaths(paths, undefined, 1);
    expect(ranked.map((p) => p.roleIds)).toEqual([
      [1, 2, 4],
      [1, 3, 4],
    ]);
    expect(ranked[0]!.likelihood).toBeCloseTo(0.72);
  });

  it("lets a large skill gap on an intermediate role outweigh transition strength", () => {
    const readiness = new Map([
      [2, 0],
      [3, 1],
    ]);
    expect(rankPaths(paths, readiness, 0).map((p) => p.roleIds[1])).toEqual([2, 3]);
    expect(rankPaths(paths, readiness, 4).map((p) => p.roleIds[1])).toEqual([3, 2]);
  });
});
