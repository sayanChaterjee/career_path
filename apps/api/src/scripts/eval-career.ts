import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { createDb } from "@careerpath/db";
import { embedTexts } from "@careerpath/data/embed";
import { substitutionGroups } from "@careerpath/data/groups";
import { loadEnv } from "../config/env";
import { createCareerRepository } from "../modules/career/career.repository";
import { DEFAULT_CAREER_SETTINGS as DEPLOYED } from "../modules/career/career.service";
import {
  buildProfile,
  computeGap,
  fitScore,
  groupRequirements,
  seniorityAllows,
  type Profile,
} from "../modules/career/gap";
import { jaccard, rankNextRoles, rankPaths, type RawPath } from "../modules/career/graph";
import { createMatcher } from "../modules/resumes/extraction/matcher";
import { dataRawDir } from "../modules/resumes/extraction/runtime";
import { bootstrap, pctInterval, pointsInterval, wilson } from "./stats";

const History = z.object({
  id: z.string(),
  roles: z.array(
    z.object({
      order: z.number(),
      slug: z.string().nullable(),
      title_generalised: z.string(),
      skills_mentioned: z.array(z.string()).nullable().optional(),
    }),
  ),
});
type History = z.infer<typeof History>;

type Move = { history: string; from: number; to: number; skills: number[] };
type Journey = { history: string; roles: number[]; skills: number[] };
type Ranker = (move: Move) => number[];
type Sighting = { history: string; title: string; role: number; skills: number[] };

const BETAS = [0, 0.5, 1, 2, 4, 8, 16];
const TRANSFER = [0.25, 0.5, 0.75];
const LAMBDAS = [0, 0.25, 0.5, 1, 2, 4];
const PRIORS = [0, 0.5, 1, 2, 4, 8, 16];
const TITLE_WEIGHTS = [0, 0.25, 0.5, 1, 2, 4];
const MARGINS = Array.from({ length: 41 }, (_, i) => i / 100);
const TARGET_PRECISION = 0.8;

function isTuning(id: string): boolean {
  return createHash("sha256").update(id).digest()[0]! % 8 < 5;
}

function score(moves: Move[], rank: Ranker) {
  let hit1 = 0;
  let hit3 = 0;
  let rr = 0;
  for (const m of moves) {
    const ranked = rank(m);
    const pos = ranked.indexOf(m.to);
    if (pos === 0) hit1++;
    if (pos >= 0 && pos < 3) hit3++;
    if (pos >= 0) rr += 1 / (pos + 1);
  }
  const n = moves.length || 1;
  return { n: moves.length, hit1: hit1 / n, hit3: hit3 / n, mrr: rr / n };
}

function pairedHit3(moves: Move[], a: Ranker, b: Ranker) {
  const hits = (rank: Ranker) =>
    moves.map((m) => {
      const pos = rank(m).indexOf(m.to);
      return pos >= 0 && pos < 3 ? 1 : 0;
    });
  const ha = hits(a);
  const hb = hits(b);
  const diff = (ix: number[]) =>
    ix.length === 0 ? 0 : ix.reduce((n, i) => n + ha[i]! - hb[i]!, 0) / ix.length;
  return {
    n: moves.length,
    point: diff(moves.map((_, i) => i)),
    interval: bootstrap(moves.length, diff),
  };
}

function withCi(rate: number, n: number): string {
  return `${pct(rate)} (${pctInterval(wilson(Math.round(rate * n), n))})`;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
}

async function main() {
  const env = loadEnv();
  const repoRoot = resolve(process.cwd(), "../..");
  const file = join(repoRoot, "data/private/career-histories.json");
  if (!existsSync(file)) {
    console.log(`no career histories at ${file}; nothing to evaluate`);
    return;
  }
  const write = process.argv.includes("--write");
  const histories = z.array(History).parse(JSON.parse(readFileSync(file, "utf8")));

  const handle = createDb(env.DATABASE_URL, { max: 2 });
  const repo = createCareerRepository(handle.db);
  const graph = await repo.loadGraph(await repo.graphVersion());
  const idBySlug = new Map(graph.roles.map((r) => [r.slug, r.id]));
  const roleIds = graph.roles.map((r) => r.id);
  const roleById = new Map(graph.roles.map((r) => [r.id, r]));
  const labels = new Map(substitutionGroups.map((g) => [g.slug, g.label]));
  const groupLabel = (slug: string) => labels.get(slug) ?? slug;

  const byRole = new Map<number, typeof graph.requirements>();
  for (const r of graph.requirements) byRole.set(r.roleId, [...(byRole.get(r.roleId) ?? []), r]);
  const grouped = new Map(
    roleIds.map((id) => [id, groupRequirements(byRole.get(id) ?? [], groupLabel)]),
  );
  const matching = new Map(
    roleIds.map((id) => [id, groupRequirements(byRole.get(id) ?? [], groupLabel, true)]),
  );
  const essentialIds = new Map(
    roleIds.map((id) => [
      id,
      new Set(
        (byRole.get(id) ?? []).filter((r) => r.relation === "essential").map((r) => r.skillId),
      ),
    ]),
  );

  const raw = dataRawDir(env);
  const matcher = createMatcher({
    db: handle.db,
    embed: (texts) => embedTexts(raw, texts),
    trigramMin: env.TRIGRAM_MATCH_MIN,
    vectorMin: env.VECTOR_MATCH_MIN,
  });
  const mentions = [
    ...new Set(histories.flatMap((h) => h.roles.flatMap((r) => r.skills_mentioned ?? []))),
  ];
  const matched = await matcher(mentions);
  const skillIdsOf = (names: string[]) => [
    ...new Set(names.map((n) => matched.get(n)?.skillId).filter((id): id is number => !!id)),
  ];
  const matchedCount = mentions.filter((m) => matched.get(m)?.skillId).length;

  const sightings: { tune: Sighting[]; test: Sighting[] } = { tune: [], test: [] };
  const moves: { tune: Move[]; test: Move[] } = { tune: [], test: [] };
  const journeys: { tune: Journey[]; test: Journey[] } = { tune: [], test: [] };
  let skippedMoves = 0;
  for (const h of histories as History[]) {
    const split = isTuning(h.id) ? "tune" : "test";
    const roles = [...h.roles].sort((a, b) => a.order - b.order);
    const sofar: string[] = [];
    for (const r of roles) {
      sofar.push(...(r.skills_mentioned ?? []));
      const id = r.slug ? idBySlug.get(r.slug) : undefined;
      if (id !== undefined) {
        sightings[split].push({
          history: h.id,
          title: r.title_generalised,
          role: id,
          skills: skillIdsOf(sofar),
        });
      }
    }
    const seen: string[] = [];
    for (let i = 0; i < roles.length - 1; i++) {
      seen.push(...(roles[i]!.skills_mentioned ?? []));
      const a = roles[i]!.slug ? idBySlug.get(roles[i]!.slug!) : undefined;
      const b = roles[i + 1]!.slug ? idBySlug.get(roles[i + 1]!.slug!) : undefined;
      if (a === undefined || b === undefined) {
        if (roles[i]!.slug !== roles[i + 1]!.slug) skippedMoves++;
        continue;
      }
      if (a === b) continue;
      moves[split].push({ history: h.id, from: a, to: b, skills: skillIdsOf(seen) });
    }

    const known = roles
      .map((r) => (r.slug ? idBySlug.get(r.slug) : undefined))
      .filter((id): id is number => id !== undefined)
      .filter((id, i, all) => i === 0 || all[i - 1] !== id);
    if (known.length >= 2 && known[0] !== known[known.length - 1]) {
      journeys[split].push({
        history: h.id,
        roles: known,
        skills: skillIdsOf(roles[0]!.skills_mentioned ?? []),
      });
    }
  }

  const profiles = new Map<string, Profile>();
  const profileOf = async (ids: number[]) => {
    const key = [...ids].sort((a, b) => a - b).join(",");
    let p = profiles.get(key);
    if (!p) {
      const rows = await repo.profileRows(ids);
      p = buildProfile(rows.skills, rows.ancestors);
      profiles.set(key, p);
    }
    return p;
  };
  const profileSync = (ids: number[]) => profiles.get([...ids].sort((a, b) => a - b).join(","))!;
  for (const m of [...moves.tune, ...moves.test]) await profileOf(m.skills);
  for (const j of [...journeys.tune, ...journeys.test]) await profileOf(j.skills);
  for (const s of [...sightings.tune, ...sightings.test]) await profileOf(s.skills);

  const allSightings = [...sightings.tune, ...sightings.test];
  const titleVectors = await embedTexts(
    raw,
    allSightings.map((s) => s.title.replace(/\([^)]*\)/g, " ").trim() || s.title),
  );
  const titleSims = new Map<Sighting, Map<number, number>>();
  for (const [i, s] of allSightings.entries()) {
    titleSims.set(s, await repo.titleSimilarity(titleVectors[i]!));
  }
  const fitCache = new Map<string, Map<number, number>>();
  const fitOf = (ids: number[], prior: number) => {
    const key = `${prior}|${[...ids].sort((a, b) => a - b).join(",")}`;
    let f = fitCache.get(key);
    if (!f) {
      const profile = profileSync(ids);
      f = new Map(
        graph.roles.map((role) => [
          role.id,
          fitScore(
            computeGap(role, matching.get(role.id)!, profile, {
              transferCredit: DEPLOYED.transferCredit,
            }),
            prior,
          ),
        ]),
      );
      fitCache.set(key, f);
    }
    return f;
  };
  const inferAccuracy = (list: Sighting[], scoreOf: (s: Sighting, roleId: number) => number) => {
    let top1 = 0;
    let top3 = 0;
    let rr = 0;
    for (const s of list) {
      const allowed = roleIds.filter((id) => seniorityAllows(s.title, roleById.get(id)!));
      const ranked = [...(allowed.length > 0 ? allowed : roleIds)].sort(
        (a, b) => scoreOf(s, b) - scoreOf(s, a) || a - b,
      );
      const pos = ranked.indexOf(s.role);
      if (pos === 0) top1++;
      if (pos >= 0 && pos < 3) top3++;
      if (pos >= 0) rr += 1 / (pos + 1);
    }
    const n = list.length || 1;
    return { n: list.length, top1: top1 / n, top3: top3 / n, mrr: rr / n };
  };
  let bestPrior = { prior: 1, mrr: -1 };
  for (const prior of PRIORS) {
    const a = inferAccuracy(sightings.tune, (s, id) => fitOf(s.skills, prior).get(id)!);
    if (a.mrr > bestPrior.mrr + 1e-9) bestPrior = { prior, mrr: a.mrr };
  }
  let bestWeight = { weight: 1, mrr: -1 };
  for (const weight of TITLE_WEIGHTS) {
    const a = inferAccuracy(
      sightings.tune,
      (s, id) => titleSims.get(s)!.get(id)! + weight * fitOf(s.skills, bestPrior.prior).get(id)!,
    );
    if (a.mrr > bestWeight.mrr + 1e-9) bestWeight = { weight, mrr: a.mrr };
  }
  const inferenceRows = [
    {
      name: `Skills only (fit, prior ${bestPrior.prior})`,
      score: (s: Sighting, id: number) => fitOf(s.skills, bestPrior.prior).get(id)!,
    },
    { name: "Title only", score: (s: Sighting, id: number) => titleSims.get(s)!.get(id)! },
    {
      name: `Title + ${bestWeight.weight} × fit`,
      score: (s: Sighting, id: number) =>
        titleSims.get(s)!.get(id)! + bestWeight.weight * fitOf(s.skills, bestPrior.prior).get(id)!,
    },
  ].map((m) => ({
    name: m.name,
    tune: inferAccuracy(sightings.tune, m.score),
    test: inferAccuracy(sightings.test, m.score),
  }));

  const chosen = (s: Sighting, id: number) =>
    titleSims.get(s)!.get(id)! + bestWeight.weight * fitOf(s.skills, bestPrior.prior).get(id)!;
  const marginOf = (s: Sighting) => {
    const allowed = roleIds.filter((id) => seniorityAllows(s.title, roleById.get(id)!));
    const ranked = [...(allowed.length > 0 ? allowed : roleIds)].sort(
      (a, b) => chosen(s, b) - chosen(s, a) || a - b,
    );
    return {
      margin: chosen(s, ranked[0]!) - chosen(s, ranked[1]!),
      right: ranked[0] === s.role,
      top5: ranked.slice(0, 5).includes(s.role),
    };
  };
  const confidence = (list: Sighting[], threshold: number) => {
    const all = list.map(marginOf);
    const sure = all.filter((m) => m.margin >= threshold);
    const unsure = all.filter((m) => m.margin < threshold);
    return {
      coverage: sure.length / (all.length || 1),
      precision: sure.filter((m) => m.right).length / (sure.length || 1),
      unsureTop5: unsure.filter((m) => m.top5).length / (unsure.length || 1),
      unsure: unsure.length,
    };
  };
  let confidentMargin = Infinity;
  for (const t of MARGINS) {
    if (confidence(sightings.tune, t).precision >= TARGET_PRECISION) {
      confidentMargin = t;
      break;
    }
  }
  const confidenceRows = [
    { name: "tuning", ...confidence(sightings.tune, confidentMargin) },
    { name: "test", ...confidence(sightings.test, confidentMargin) },
  ];

  const readinessCache = new Map<string, Map<number, number>>();
  const readinessOf = (ids: number[], transferCredit: number) => {
    const key = `${transferCredit}|${[...ids].sort((a, b) => a - b).join(",")}`;
    let r = readinessCache.get(key);
    if (!r) {
      const profile = profileSync(ids);
      r = new Map(
        graph.roles.map((role) => [
          role.id,
          computeGap(role, grouped.get(role.id)!, profile, { transferCredit }).readiness,
        ]),
      );
      readinessCache.set(key, r);
    }
    return r;
  };

  const jaccardRank: Ranker = (m) => {
    const mine = new Set(m.skills);
    return roleIds
      .filter((id) => id !== m.from)
      .map((id) => ({ id, s: jaccard(mine, essentialIds.get(id)!) }))
      .sort((a, b) => b.s - a.s || a.id - b.id)
      .map((x) => x.id);
  };
  const combined =
    (beta: number, transferCredit: number): Ranker =>
    (m) =>
      rankNextRoles(m.from, roleIds, graph.edges, readinessOf(m.skills, transferCredit), beta).map(
        (s) => s.roleId,
      );
  const readinessOnly =
    (transferCredit: number): Ranker =>
    (m) => {
      const ready = readinessOf(m.skills, transferCredit);
      return roleIds
        .filter((id) => id !== m.from)
        .sort((a, b) => ready.get(b)! - ready.get(a)! || a - b);
    };

  let best = {
    beta: DEPLOYED.beta,
    transferCredit: DEPLOYED.transferCredit,
    mrr: score(moves.tune, combined(DEPLOYED.beta, DEPLOYED.transferCredit)).mrr,
  };
  const grid: { beta: number; transferCredit: number; mrr: number; hit3: number }[] = [];
  for (const transferCredit of TRANSFER) {
    for (const beta of BETAS) {
      const s = score(moves.tune, combined(beta, transferCredit));
      grid.push({ beta, transferCredit, mrr: s.mrr, hit3: s.hit3 });
      if (s.mrr > best.mrr + 1e-9) best = { beta, transferCredit, mrr: s.mrr };
    }
  }

  const methods: [string, Ranker][] = [
    ["Jaccard (skills only, baseline)", jaccardRank],
    ["Readiness (skills only)", readinessOnly(best.transferCredit)],
    ["Graph (transition strength only)", combined(0, best.transferCredit)],
    [`Graph × readiness (beta ${best.beta})`, combined(best.beta, best.transferCredit)],
  ];
  const nextResults = methods.map(([name, rank]) => ({
    name,
    tune: score(moves.tune, rank),
    test: score(moves.test, rank),
  }));

  const pathCache = new Map<string, RawPath[]>();
  const candidates = async (from: number, to: number) => {
    const key = `${from}:${to}`;
    let p = pathCache.get(key);
    if (!p) {
      p = await repo.paths(from, to, 4, 12);
      pathCache.set(key, p);
    }
    return p;
  };
  const pathScore = async (list: Journey[], lambda: number) => {
    let reachable = 0;
    let hit1 = 0;
    let hit3 = 0;
    let firstStep = 0;
    let eligible = 0;
    for (const j of list) {
      const from = j.roles[0]!;
      const to = j.roles[j.roles.length - 1]!;
      const found = await candidates(from, to);
      if (found.length > 0) reachable++;
      const ranked = rankPaths(found, readinessOf(j.skills, best.transferCredit), lambda);
      if (j.roles.length - 1 > 4) continue;
      eligible++;
      const actual = j.roles.join(",");
      const pos = ranked.findIndex((p) => p.roleIds.join(",") === actual);
      if (pos === 0) hit1++;
      if (pos >= 0 && pos < 3) hit3++;
      if (ranked[0] && ranked[0].roleIds[1] === j.roles[1]) firstStep++;
    }
    const n = list.length || 1;
    const e = eligible || 1;
    return {
      n: list.length,
      eligible,
      reachable: reachable / n,
      hit1: hit1 / e,
      hit3: hit3 / e,
      firstStep: firstStep / e,
    };
  };

  const deployedPaths = await pathScore(journeys.tune, DEPLOYED.lambda);
  let bestLambda = {
    lambda: DEPLOYED.lambda,
    hit3: deployedPaths.hit3,
    hit1: deployedPaths.hit1,
  };
  for (const lambda of LAMBDAS) {
    const s = await pathScore(journeys.tune, lambda);
    if (s.hit3 > bestLambda.hit3 || (s.hit3 === bestLambda.hit3 && s.hit1 > bestLambda.hit1)) {
      bestLambda = { lambda, hit3: s.hit3, hit1: s.hit1 };
    }
  }
  const pathResults = [
    { name: "Graph only (lambda 0)", lambda: 0 },
    { name: `Personalised (lambda ${bestLambda.lambda})`, lambda: bestLambda.lambda },
  ];
  const pathRows = [];
  for (const p of pathResults) {
    pathRows.push({
      ...p,
      tune: await pathScore(journeys.tune, p.lambda),
      test: await pathScore(journeys.test, p.lambda),
    });
  }

  const timings: number[] = [];
  for (const a of roleIds) {
    for (const b of roleIds) {
      if (a === b) continue;
      const start = performance.now();
      await repo.paths(a, b, 4, 12);
      timings.push(performance.now() - start);
    }
  }

  const edgeSet = new Set(graph.edges.map((e) => `${e.from}>${e.to}`));
  const allMoves = [...moves.tune, ...moves.test];
  const inGraph = allMoves.filter((m) => edgeSet.has(`${m.from}>${m.to}`)).length;
  const observed = new Set(allMoves.map((m) => `${m.from}>${m.to}`));
  const SOURCES = ["manual", "onet_related", "shared_occupation", "esco_broader"];
  const bySource = SOURCES.map((source) => {
    const withSource = graph.edges.filter((e) => (e.sources ?? []).includes(source));
    const only = withSource.filter((e) => (e.sources ?? []).length === 1);
    const seen = (list: typeof withSource) =>
      list.filter((e) => observed.has(`${e.from}>${e.to}`)).length;
    return {
      source,
      edges: withSource.length,
      confirmed: seen(withSource),
      only: only.length,
      onlyConfirmed: seen(only),
    };
  });

  const lines: string[] = [
    "# Career gap and path evaluation",
    "",
    `Generated by \`npm run eval:career -- --write\` on ${new Date().toLocaleDateString("en-CA")}.`,
    `Data: ${histories.length} anonymised career histories (private, aggregate results only), split by a hash of the id into tuning (${moves.tune.length} moves, ${journeys.tune.length} journeys) and held-out test (${moves.test.length} moves, ${journeys.test.length} journeys). ${skippedMoves} moves skipped because a role could not be mapped.`,
    `Graph coverage: ${inGraph}/${allMoves.length} observed moves are a direct transition in the graph.`,
    "",
    "Edges confirmed by the histories: an edge counts as confirmed when at least one person made that move. O*NET relations describe US occupations.",
    "",
    "| Edge source | Edges | Confirmed | Edges from this source only | Of those, confirmed |",
    "| --- | --- | --- | --- | --- |",
    ...bySource.map(
      (b) => `| ${b.source} | ${b.edges} | ${b.confirmed} | ${b.only} | ${b.onlyConfirmed} |`,
    ),
    "",
    `Skills: ${matchedCount}/${mentions.length} distinct skill mentions matched to the taxonomy; a person's skills at a move are everything mentioned up to and including their current role.`,
    "",
    "Test figures carry a 95% Wilson interval. It treats each move or role as independent, but several come from the same person, so the true uncertainty is somewhat wider. Every threshold and weight was chosen on the tuning split; the test split was only scored.",
    "",
    "## Current role from a job title and skills",
    "",
    `Each labelled role in the histories (${sightings.test.length} test, ${sightings.tune.length} tuning) is a job title plus the skills mentioned so far; the task is to name the role. Titles are matched against ${"`role_titles`"} (seed titles and ESCO occupation titles) by embedding similarity; titles with senior words never map to a role titled junior, and titles with junior words never to architect or manager levels.`,
    "",
    "| Method | Test top-1 | Test top-3 | Tuning top-1 | Tuning top-3 |",
    "| --- | --- | --- | --- | --- |",
    ...inferenceRows.map(
      (r) =>
        `| ${r.name} | ${withCi(r.test.top1, r.test.n)} | ${withCi(r.test.top3, r.test.n)} | ${pct(r.tune.top1)} | ${pct(r.tune.top3)} |`,
    ),
    "",
    `Fit score = earned importance / (total essential importance + prior): the prior keeps roles with few requirements from winning on little evidence. Prior and title weight chosen by MRR on the tuning split.`,
    "",
    "### When to ask the user",
    "",
    `The guess counts as confident when the top role's score leads the runner-up by at least the margin; otherwise the app shows the top five and asks. Margin chosen on the tuning split as the smallest giving at least ${pct(TARGET_PRECISION)} top-1 accuracy among confident guesses: ${confidentMargin}.`,
    "",
    "| Split | Confident share | Top-1 when confident | Asked | Right role in the top 5 when asked |",
    "| --- | --- | --- | --- | --- |",
    ...confidenceRows.map(
      (r) =>
        `| ${r.name} | ${pct(r.coverage)} | ${pct(r.precision)} | ${r.unsure} | ${pct(r.unsureTop5)} |`,
    ),
    "",
    "## Next role: top-3 prediction",
    "",
    "Given the current role and the skills so far, rank all other roles; the actual next role should be near the top.",
    "",
    "| Method | Test hit@1 | Test hit@3 | Test MRR | Tuning hit@3 | Tuning MRR |",
    "| --- | --- | --- | --- | --- | --- |",
    ...nextResults.map(
      (r) =>
        `| ${r.name} | ${withCi(r.test.hit1, r.test.n)} | ${withCi(r.test.hit3, r.test.n)} | ${r.test.mrr.toFixed(3)} | ${pct(r.tune.hit3)} | ${r.tune.mrr.toFixed(3)} |`,
    ),
    "",
    (() => {
      const d = pairedHit3(moves.test, methods[2]![1], methods[0]![1]);
      return `Paired on the same ${d.n} test moves, graph − Jaccard hit@3: ${d.point >= 0 ? "+" : "−"}${Math.abs(d.point * 100).toFixed(1)} points (95% bootstrap interval ${pointsInterval(d.interval)}).`;
    })(),
    "",
    `Score = reach × (1 + beta × readiness), where reach is the transition strength (product over two moves for roles two moves away) and readiness the skill coverage of the candidate role; roles out of reach are ordered by readiness. Tuned on the tuning split only, keeping the deployed value (beta ${DEPLOYED.beta}, transferable credit ${DEPLOYED.transferCredit}) unless another is strictly better: beta ${best.beta}, transferable credit ${best.transferCredit}.${best.beta !== DEPLOYED.beta || best.transferCredit !== DEPLOYED.transferCredit ? " **The deployed settings differ; update DEFAULT_CAREER_SETTINGS.**" : ""}`,
    "",
    "## Whole path: start role to final role",
    "",
    "| Ranking | Test reachable within 4 moves | Test path hit@1 | Test path hit@3 | Test first step right | Tuning path hit@3 |",
    "| --- | --- | --- | --- | --- | --- |",
    ...pathRows.map(
      (r) =>
        `| ${r.name} | ${pct(r.test.reachable)} | ${withCi(r.test.hit1, r.test.eligible)} | ${withCi(r.test.hit3, r.test.eligible)} | ${pct(r.test.firstStep)} | ${pct(r.tune.hit3)} |`,
    ),
    "",
    `Path hit counts only journeys of at most 4 moves (${pathRows[0]!.test.eligible} test, ${pathRows[0]!.tune.eligible} tuning). Lambda weighs the skill gap of intermediate roles against transition strength; tuned on the tuning split, keeping the deployed ${DEPLOYED.lambda} unless another is strictly better.${bestLambda.lambda !== DEPLOYED.lambda ? " **The deployed lambda differs; update DEFAULT_CAREER_SETTINGS.**" : ""}`,
    "",
    "## Path query latency",
    "",
    `Recursive CTE over ${graph.edges.length} transitions, all ${timings.length} ordered role pairs, up to 4 moves, 12 candidates: p50 ${quantile(timings, 0.5).toFixed(1)} ms, p95 ${quantile(timings, 0.95).toFixed(1)} ms, max ${Math.max(...timings).toFixed(1)} ms.`,
    "",
    "## Tuning grid (MRR on the tuning split)",
    "",
    `| beta | ${TRANSFER.map((t) => `transfer ${t}`).join(" | ")} |`,
    `| --- | ${TRANSFER.map(() => "---").join(" | ")} |`,
    ...BETAS.map(
      (b) =>
        `| ${b} | ${TRANSFER.map((t) => grid.find((g) => g.beta === b && g.transferCredit === t)!.mrr.toFixed(3)).join(" | ")} |`,
    ),
    "",
  ];
  console.log(lines.join("\n"));
  if (write) {
    writeFileSync(join(repoRoot, "docs/career-eval.md"), lines.join("\n"));
    console.log("wrote docs/career-eval.md");
  }
  await handle.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
