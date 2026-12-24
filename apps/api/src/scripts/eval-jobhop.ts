import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "csv-parse/sync";
import { sql } from "drizzle-orm";
import { parquetReadObjects } from "hyparquet";
import { createDb } from "@careerpath/db";
import { loadEnv } from "../config/env";
import { dataRawDir } from "../modules/resumes/extraction/runtime";
import { bootstrap, pctInterval, pointsInterval } from "./stats";

const SPLITS = ["train", "val", "test"] as const;
type Split = (typeof SPLITS)[number];
type Move = { from: string; to: string };
type Scorer = (from: string) => Map<string, number>;

function quarter(q: unknown): number | null {
  if (typeof q !== "string") return null;
  const m = /^Q([1-4]) (\d{4})$/.exec(q.trim());
  return m ? Number(m[2]) * 4 + Number(m[1]) - 1 : null;
}

async function readSplit(dir: string, split: Split) {
  const buf = readFileSync(join(dir, `JobHop_v2_${split}.parquet`));
  const file = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return (await parquetReadObjects({
    file,
    columns: ["resume_id", "matched_code", "start_date", "end_date"],
  })) as {
    resume_id: bigint;
    matched_code: string | null;
    start_date: unknown;
    end_date: unknown;
  }[];
}

function rankOf(scores: Map<string, number>, target: string) {
  const t = scores.get(target) ?? 0;
  let better = 0;
  let tied = 0;
  for (const s of scores.values()) {
    if (s > t) better++;
    else if (s === t) tied++;
  }
  const hit = (k: number) => Math.min(1, Math.max(0, (k - better) / tied));
  let rr = 0;
  for (let p = better + 1; p <= better + tied; p++) rr += 1 / p;
  return { hit1: hit(1), hit3: hit(3), rr: rr / tied };
}

async function main() {
  const env = loadEnv();
  const write = process.argv.includes("--write");
  const raw = dataRawDir(env);
  const { db, close } = createDb(env.DATABASE_URL, { max: 2 });

  const occupations = parse(readFileSync(join(raw, "esco", "occupations_en.csv")), {
    columns: true,
  }) as { conceptUri: string; code: string }[];
  const codeOf = new Map(occupations.map((o) => [o.conceptUri, o.code]));

  const roleRows = (
    await db.execute<{ slug: string; uris: string[]; level: number; entry: boolean }>(sql`
      select slug, esco_occupation_uris as uris, level, is_entry_level as entry
      from roles where retired_at is null order by slug`)
  ).rows;
  const roles = roleRows.map((r) => r.slug);
  const level = new Map(roleRows.map((r) => [r.slug, r.level]));
  const entry = new Set(roleRows.filter((r) => r.entry).map((r) => r.slug));
  const codeRoles = new Map<string, Set<string>>();
  for (const r of roleRows)
    for (const uri of r.uris) {
      const code = codeOf.get(uri);
      if (code) codeRoles.set(code, (codeRoles.get(code) ?? new Set()).add(r.slug));
    }
  const roleOf = (code: string | null): string | null => {
    if (!code || code === "unknown") return null;
    const parts = code.split(".");
    for (let n = parts.length; n > 0; n--) {
      const owners = codeRoles.get(parts.slice(0, n).join("."));
      if (owners) return owners.size === 1 ? [...owners][0]! : null;
    }
    return null;
  };

  const strength = new Map<string, Map<string, number>>();
  for (const e of (
    await db.execute<{ f: string; t: string; s: number }>(sql`
      select f.slug as f, t.slug as t, rt.strength as s from role_transitions rt
      join roles f on f.id = rt.from_role_id join roles t on t.id = rt.to_role_id`)
  ).rows) {
    const m = strength.get(e.f) ?? new Map<string, number>();
    m.set(e.t, Number(e.s));
    strength.set(e.f, m);
  }
  const edgeCount = [...strength.values()].reduce((n, m) => n + m.size, 0);

  const moves = {} as Record<Split, Move[]>;
  for (const split of SPLITS) {
    const byPerson = new Map<bigint, { role: string | null; start: number; end: number }[]>();
    for (const row of await readSplit(join(raw, "jobhop"), split)) {
      const start = quarter(row.start_date);
      if (start === null) continue;
      const list = byPerson.get(row.resume_id) ?? [];
      list.push({ role: roleOf(row.matched_code), start, end: quarter(row.end_date) ?? Infinity });
      byPerson.set(row.resume_id, list);
    }
    moves[split] = [];
    for (const jobs of byPerson.values()) {
      jobs.sort((a, b) => a.start - b.start || a.end - b.end);
      for (let i = 1; i < jobs.length; i++) {
        const a = jobs[i - 1]!.role;
        const b = jobs[i]!.role;
        if (a && b && a !== b) moves[split].push({ from: a, to: b });
      }
    }
  }

  const counts = new Map<string, Map<string, number>>();
  const arrivals = new Map<string, number>();
  for (const m of moves.train) {
    const row = counts.get(m.from) ?? new Map<string, number>();
    row.set(m.to, (row.get(m.to) ?? 0) + 1);
    counts.set(m.from, row);
    arrivals.set(m.to, (arrivals.get(m.to) ?? 0) + 1);
  }
  const popularity = new Map(roles.map((r) => [r, (arrivals.get(r) ?? 0) / moves.train.length]));

  const others = (from: string) => roles.filter((r) => r !== from);
  const graph: Scorer = (from) => {
    const direct = strength.get(from) ?? new Map<string, number>();
    return new Map(
      others(from).map((to) => {
        let reach = direct.get(to) ?? 0;
        for (const [mid, s] of direct) {
          if (mid === to) continue;
          reach = Math.max(reach, s * (strength.get(mid)?.get(to) ?? 0));
        }
        return [to, reach];
      }),
    );
  };
  const markov: Scorer = (from) => {
    const row = counts.get(from) ?? new Map<string, number>();
    const total = [...row.values()].reduce((n, c) => n + c, 0);
    return new Map(
      others(from).map((to) => [to, ((row.get(to) ?? 0) + popularity.get(to)!) / (total + 1)]),
    );
  };
  const popular: Scorer = (from) => new Map(others(from).map((to) => [to, popularity.get(to)!]));
  const blend =
    (alpha: number): Scorer =>
    (from) => {
      const g = graph(from);
      const m = markov(from);
      return new Map(others(from).map((to) => [to, (1 - alpha) * g.get(to)! + alpha * m.get(to)!]));
    };

  const evaluate = (scorer: Scorer, list: Move[]) => list.map((m) => rankOf(scorer(m.from), m.to));
  const mean = (xs: number[], idx = xs.map((_, i) => i)) =>
    idx.reduce((n, i) => n + xs[i]!, 0) / (idx.length || 1);

  const alphas = Array.from({ length: 11 }, (_, i) => i / 10);
  let best = { alpha: 0, mrr: mean(evaluate(blend(0), moves.val).map((r) => r.rr)) };
  const grid: [number, number][] = [];
  for (const alpha of alphas) {
    const mrr = mean(evaluate(blend(alpha), moves.val).map((r) => r.rr));
    grid.push([alpha, mrr]);
    if (mrr > best.mrr + 1e-9) best = { alpha, mrr };
  }

  const methods: [string, Scorer][] = [
    ["Popularity (most common destinations in train)", popular],
    ["Graph (deployed transition strengths, two-move reach)", graph],
    ["Markov (train counts, smoothed toward popularity)", markov],
    [`Graph + Markov blend (alpha ${best.alpha}, chosen on validation)`, blend(best.alpha)],
  ];
  const test = moves.test;
  const results = methods.map(([name, scorer]) => ({ name, r: evaluate(scorer, test) }));
  const n = test.length;

  const lines = [
    "# Next role on public career moves (JobHop)",
    "",
    `Generated by \`npm run eval:jobhop -- --write\` on ${new Date().toLocaleDateString("en-CA")}.`,
    "",
    'Data: JobHop v2 (Johary, Bied, Mara and De Bie, "JobHop v2: A Large-Scale Career Trajectory Dataset from Unstructured Resumes", RecSys in HR 2026, [arXiv 2607.11715](https://arxiv.org/abs/2607.11715); data [aida-ugent/JobHop](https://huggingface.co/datasets/aida-ugent/JobHop), CC BY 4.0, provided by VDAB), career histories from pseudonymised resumes of jobseekers in Flanders, each job coded to an ESCO occupation. A job maps to a CareerPath role when its ESCO code, or the nearest broader code that a role lists, belongs to exactly one role; codes shared by several roles (software developer, web developer, ICT system administrator) are left out. A move is two consecutive jobs, by start date, mapped to two different roles. The dataset\'s own train, validation and test splits are used; only aggregate counts are reported.',
    "",
    `Moves: ${moves.train.length} train, ${moves.val.length} validation, ${n} test. Graph: ${edgeCount} edges among ${roles.length} roles.`,
    "",
    "Task: given the current role, rank the other roles; the actual next role should be near the top. Tied scores count at their average rank. Intervals are 95% bootstrap over test moves.",
    "",
    "| Method | Test hit@1 | Test hit@3 | Test MRR | Hit@3 95% interval |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const { name, r } of results) {
    const hit3 = r.map((x) => x.hit3);
    lines.push(
      `| ${name} | ${(mean(r.map((x) => x.hit1)) * 100).toFixed(1)}% | ${(mean(hit3) * 100).toFixed(1)}% | ${mean(r.map((x) => x.rr)).toFixed(3)} | ${pctInterval(bootstrap(n, (idx) => mean(hit3, idx)))} |`,
    );
    console.log(
      `${name}: hit@3 ${(mean(hit3) * 100).toFixed(1)}%, MRR ${mean(r.map((x) => x.rr)).toFixed(3)}`,
    );
  }
  const g = results[1]!.r;
  const diff = (other: typeof g, key: "hit3" | "rr") =>
    bootstrap(
      n,
      (idx) =>
        mean(
          other.map((x) => x[key]),
          idx,
        ) -
        mean(
          g.map((x) => x[key]),
          idx,
        ),
    );
  const m = results[2]!.r;
  const b = results[3]!.r;
  const inEdges = test.filter((x) => strength.get(x.from)?.has(x.to)).length;
  const intoEntry = test.filter((x) => entry.has(x.to)).length;
  const down = test.filter((x) => (level.get(x.to) ?? 0) < (level.get(x.from) ?? 0)).length;
  lines.push(
    "",
    `- Markov − graph, hit@3: ${((mean(m.map((x) => x.hit3)) - mean(g.map((x) => x.hit3))) * 100).toFixed(1)} points (${pointsInterval(diff(m, "hit3"))}); MRR ${(mean(m.map((x) => x.rr)) - mean(g.map((x) => x.rr))).toFixed(3)}.`,
    `- Blend − graph, hit@3: ${((mean(b.map((x) => x.hit3)) - mean(g.map((x) => x.hit3))) * 100).toFixed(1)} points (${pointsInterval(diff(b, "hit3"))}).`,
    `- ${inEdges} of ${n} test moves (${((inEdges / n) * 100).toFixed(1)}%) follow a direct graph edge. ${intoEntry} go into an entry-level role and ${down} to a lower level; the graph leaves out such moves by design, so it cannot rank them high.`,
    "",
    "Blend weight on the validation split (MRR):",
    "",
    "| alpha | " + grid.map(([a]) => a).join(" | ") + " |",
    "| --- | " + grid.map(() => "---").join(" | ") + " |",
    "| MRR | " + grid.map(([, v]) => v.toFixed(3)).join(" | ") + " |",
    "",
    "## Reading it",
    "",
    "- Only about 1% of JobHop jobs map to a CareerPath role, and 14 of the 46 roles never appear, so this checks the graph on the roles JobHop covers well (IT support, networking, QA, data, project and product management), not on every role.",
    "- The hand-built graph ranks real next moves worse than simply suggesting the most common destinations, and counting moves does far better. Most real moves here are lateral or step down (back to IT support, into entry-level roles), which the graph leaves out on purpose because it lists moves worth aiming for, not moves people happen to make. So this does not show the suggested paths are bad advice; it shows the graph is not a forecast of what people do next, and the app should not describe it as one.",
    "- Validation preferred the counts alone at every blend weight. The blend mixes raw scores (graph strengths up to 1, count-based probabilities mostly under 0.1), so an intermediate weight is not a calibrated mix; with this little data that was not worth a second design after seeing the result.",
    "- The population is jobseekers registered with a Flemish public employment service. It is not a sample of software careers in general, and it includes moves the app would not suggest, such as moving back to IT support.",
    "",
  );

  const text = lines.join("\n");
  if (write) {
    const out = resolve(process.cwd(), "../../docs/jobhop-eval.md");
    writeFileSync(out, text);
    console.log(`wrote ${out}`);
  } else console.log(`\n${text}`);
  await close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
