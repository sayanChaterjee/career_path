import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "@careerpath/db";
import { embedTexts } from "@careerpath/data/embed";
import { loadEnv } from "../config/env";
import { configurePrices } from "../modules/llm/cost";
import { loadDictionary } from "../modules/resumes/extraction/keyword";
import { evalModels } from "./eval-models";
import { bootstrap, pctInterval, pointsInterval } from "./stats";
import { createMatcher } from "../modules/resumes/extraction/matcher";
import {
  prepareText,
  runPipeline,
  type Mode,
  type PipelineResult,
} from "../modules/resumes/extraction/pipeline";
import { dataRawDir } from "../modules/resumes/extraction/runtime";

type Case = { id: string; text: string; gold: string[]; private: boolean };

type GoldItem = { names: string[]; ids: Set<number>; covered: boolean };

type CaseResult = {
  id: string;
  private: boolean;
  tp: number;
  fp: number;
  fn: number;
  goldTotal: number;
  goldCovered: number;
  falsePositives: string[];
  falseNegatives: string[];
  droppedNoEvidence: number;
  mentions: number;
  ms: number;
  tokens: number;
  cost: number;
  degraded: boolean;
  llmErrors: string[];
  error?: string;
};

function loadCases(dir: string, isPrivate: boolean): Case[] {
  const goldPath = join(dir, "gold.json");
  if (!existsSync(goldPath)) return [];
  const gold = JSON.parse(readFileSync(goldPath, "utf8")) as Record<string, string[]>;
  const casesDir = join(dir, "cases");
  return readdirSync(casesDir)
    .filter((f) => f.endsWith(".txt"))
    .map((f) => {
      const id = basename(f, ".txt");
      const labels = gold[id];
      if (!labels) throw new Error(`no gold labels for case ${id}`);
      return {
        id,
        text: readFileSync(join(casesDir, f), "utf8"),
        gold: labels,
        private: isPrivate,
      };
    });
}

async function resolveGold(db: Database, cases: Case[]): Promise<Map<string, GoldItem[]>> {
  const labels = [
    ...new Set(
      cases.flatMap((c) => c.gold.filter((g) => !g.startsWith("!")).flatMap((g) => g.split("|"))),
    ),
  ];
  const { rows } = await db.execute<{ id: number; label: string }>(sql`
    select s.id, s.label from skills s
    join json_array_elements_text(${JSON.stringify(labels)}::json) as l(label) on s.label = l.label
    where s.retired_at is null
  `);
  const byLabel = new Map<string, number[]>();
  for (const r of rows) byLabel.set(r.label, [...(byLabel.get(r.label) ?? []), r.id]);
  const missing = labels.filter((l) => !byLabel.has(l));
  if (missing.length > 0)
    throw new Error(
      `gold labels not in the taxonomy: ${missing.join(", ")} (prefix with "!" if expected)`,
    );

  return new Map(
    cases.map((c) => [
      c.id,
      c.gold.map((g) => {
        if (g.startsWith("!"))
          return { names: [g.slice(1)], ids: new Set<number>(), covered: false };
        const names = g.split("|");
        return { names, ids: new Set(names.flatMap((n) => byLabel.get(n) ?? [])), covered: true };
      }),
    ]),
  );
}

function score(c: Case, gold: GoldItem[], result: PipelineResult, ms: number): CaseResult {
  const predicted = result.skills.filter((s) => s.skillId !== null);
  const predictedIds = new Set(predicted.map((s) => s.skillId!));
  const goldIds = new Set(gold.flatMap((g) => [...g.ids]));
  const covered = gold.filter((g) => g.covered);
  const hit = covered.filter((g) => [...g.ids].some((id) => predictedIds.has(id)));
  const fps = predicted.filter((s) => !goldIds.has(s.skillId!));
  return {
    id: c.id,
    private: c.private,
    tp: hit.length,
    fp: fps.length,
    fn: covered.length - hit.length,
    goldTotal: gold.length,
    goldCovered: covered.length,
    falsePositives: fps.map((s) => `${s.label} ← "${s.mention}" (${s.source}/${s.matchTier})`),
    falseNegatives: covered.filter((g) => !hit.includes(g)).map((g) => g.names.join(" | ")),
    droppedNoEvidence: result.stats.droppedNoEvidence,
    mentions: result.stats.mentions,
    ms,
    tokens: (result.llm?.usage.inputTokens ?? 0) + (result.llm?.usage.outputTokens ?? 0),
    cost: result.llm?.usage.costUsd ?? 0,
    degraded: result.stats.degraded,
    llmErrors: result.llmErrors,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function tokenPacer(perMinute: number) {
  const spent: { at: number; tokens: number }[] = [];
  let estimate = 4000;
  return {
    async wait() {
      if (perMinute <= 0) return;
      for (;;) {
        const now = Date.now();
        while (spent.length && now - spent[0]!.at > 60_000) spent.shift();
        const used = spent.reduce((n, s) => n + s.tokens, 0);
        if (used + estimate <= perMinute || spent.length === 0) return;
        await sleep(spent[0]!.at + 60_000 - now + 250);
      }
    },
    record(tokens: number) {
      if (tokens <= 0) return;
      spent.push({ at: Date.now(), tokens });
      estimate = Math.max(estimate, tokens);
    },
  };
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
}

function f1Of(results: CaseResult[]): number {
  const tp = results.reduce((n, r) => n + r.tp, 0);
  const fp = results.reduce((n, r) => n + r.fp, 0);
  const fn = results.reduce((n, r) => n + r.fn, 0);
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
}

function f1Interval(results: CaseResult[]) {
  const ok = results.filter((r) => !r.error);
  return bootstrap(ok.length, (ix) => f1Of(ix.map((i) => ok[i]!)));
}

function f1Difference(a: CaseResult[], b: CaseResult[]) {
  const pairs = a
    .filter((r) => !r.error)
    .map((r) => [r, b.find((x) => x.id === r.id && !x.error)] as const)
    .filter((p): p is readonly [CaseResult, CaseResult] => !!p[1]);
  return {
    n: pairs.length,
    point: f1Of(pairs.map((p) => p[0])) - f1Of(pairs.map((p) => p[1])),
    interval: bootstrap(
      pairs.length,
      (ix) => f1Of(ix.map((i) => pairs[i]![0])) - f1Of(ix.map((i) => pairs[i]![1])),
    ),
  };
}

function summarize(results: CaseResult[]) {
  const ok = results.filter((r) => !r.error);
  const tp = ok.reduce((n, r) => n + r.tp, 0);
  const fp = ok.reduce((n, r) => n + r.fp, 0);
  const fn = ok.reduce((n, r) => n + r.fn, 0);
  const goldTotal = ok.reduce((n, r) => n + r.goldTotal, 0);
  const goldCovered = ok.reduce((n, r) => n + r.goldCovered, 0);
  const mentions = ok.reduce((n, r) => n + r.mentions, 0);
  const dropped = ok.reduce((n, r) => n + r.droppedNoEvidence, 0);
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return {
    cases: ok.length,
    errors: results.length - ok.length,
    degraded: ok.filter((r) => r.degraded).length,
    precision,
    recall,
    f1,
    coverage: goldTotal === 0 ? 0 : goldCovered / goldTotal,
    endToEndRecall: goldTotal === 0 ? 0 : tp / goldTotal,
    unsupportedQuotes: mentions === 0 ? null : dropped / mentions,
    p50: quantile(
      ok.map((r) => r.ms),
      0.5,
    ),
    p95: quantile(
      ok.map((r) => r.ms),
      0.95,
    ),
    tokens: ok.length === 0 ? 0 : Math.round(ok.reduce((n, r) => n + r.tokens, 0) / ok.length),
    cost: ok.length === 0 ? 0 : ok.reduce((n, r) => n + r.cost, 0) / ok.length,
  };
}

function llmCache(dir: string, model: string): LanguageModelMiddleware {
  mkdirSync(dir, { recursive: true });
  return {
    specificationVersion: "v4",
    wrapGenerate: async ({ doGenerate, params }) => {
      const key = createHash("sha256")
        .update(
          JSON.stringify([
            model,
            params.prompt,
            params.responseFormat ?? null,
            params.temperature ?? null,
          ]),
        )
        .digest("hex");
      const file = join(dir, `${key}.json`);
      if (existsSync(file)) {
        const cached = JSON.parse(readFileSync(file, "utf8"));
        if (cached.response?.timestamp)
          cached.response.timestamp = new Date(cached.response.timestamp);
        return cached;
      }
      const result = await doGenerate();
      writeFileSync(file, JSON.stringify(result));
      return result;
    },
  };
}

async function main() {
  const env = loadEnv();
  configurePrices(env.LLM_PRICES);
  const args = process.argv.slice(2);
  const modeArg = args.find((a) => a.startsWith("--modes="))?.split("=")[1] ?? "keyword,llm,hybrid";
  const write = args.includes("--write");
  const tpmArg = args.find((a) => a.startsWith("--tpm="))?.split("=")[1];
  const repoRoot = resolve(process.cwd(), "../..");

  const handle = createDb(env.DATABASE_URL, { max: 2 });
  const cases = [
    ...loadCases(resolve(process.cwd(), "eval/extraction"), false),
    ...loadCases(join(repoRoot, "data/private/extraction-eval"), true),
  ];
  const gold = await resolveGold(handle.db, cases);
  const needsLlm = modeArg.split(",").some((m) => m === "llm" || m === "hybrid");
  const raw = dataRawDir(env);
  const cacheDir = args.includes("--llm-cache") ? join(raw, "llm-cache", "extraction") : null;
  const llm = (needsLlm ? evalModels(env, process.argv.slice(2)) : []).map((m) =>
    cacheDir
      ? {
          ...m,
          languageModel: wrapLanguageModel({
            model: m.languageModel as never,
            middleware: llmCache(cacheDir, m.model),
          }),
        }
      : m,
  );
  const matcher = createMatcher({
    db: handle.db,
    embed: (texts) => embedTexts(raw, texts),
    trigramMin: env.TRIGRAM_MATCH_MIN,
    vectorMin: env.VECTOR_MATCH_MIN,
  });
  const dictionary = loadDictionary(handle.db);
  const pacer = tokenPacer(
    tpmArg !== undefined ? Number(tpmArg) : llm[0]?.provider === "groq" ? 7000 : 0,
  );

  const modes = modeArg
    .split(",")
    .filter((m): m is Mode => ["llm", "keyword", "hybrid"].includes(m));
  const report: { mode: Mode; summary: ReturnType<typeof summarize>; results: CaseResult[] }[] = [];

  for (const mode of modes) {
    if (mode !== "keyword" && llm.length === 0) {
      console.log(`skip ${mode}: no LLM provider configured`);
      continue;
    }
    const results: CaseResult[] = [];
    for (const c of cases) {
      try {
        let result: PipelineResult | undefined;
        let ms = 0;
        for (let attempt = 1; !result; attempt++) {
          if (mode !== "keyword") await pacer.wait();
          const start = performance.now();
          const run = await runPipeline(prepareText(c.text), {
            mode,
            llm,
            llmTimeoutMs: env.LLM_TIMEOUT_MS,
            dictionary: () => dictionary,
            matcher,
            allowKeywordFallback: false,
          }).catch((err: unknown) => {
            if (attempt >= 3) throw err;
            console.log(
              `  ${c.id}: ${err instanceof Error ? err.message : String(err)}; retrying in 60 s`,
            );
            return undefined;
          });
          ms = Math.round(performance.now() - start);
          if (run) {
            pacer.record((run.llm?.usage.inputTokens ?? 0) + (run.llm?.usage.outputTokens ?? 0));
            result = run;
          } else await sleep(60_000);
        }
        results.push(score(c, gold.get(c.id)!, result, ms));
      } catch (err) {
        results.push({
          id: c.id,
          private: c.private,
          tp: 0,
          fp: 0,
          fn: 0,
          goldTotal: 0,
          goldCovered: 0,
          falsePositives: [],
          falseNegatives: [],
          droppedNoEvidence: 0,
          mentions: 0,
          ms: 0,
          tokens: 0,
          cost: 0,
          degraded: false,
          llmErrors: [],
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    const summary = summarize(results);
    report.push({ mode, summary, results });
    console.log(
      `${mode.padEnd(8)} P ${pct(summary.precision)}  R ${pct(summary.recall)}  F1 ${pct(summary.f1)}  coverage ${pct(summary.coverage)}  e2e recall ${pct(summary.endToEndRecall)}  p50 ${summary.p50} ms  errors ${summary.errors}  degraded ${summary.degraded}`,
    );
    for (const r of results) {
      if (r.error) console.log(`  ${r.id}: ERROR ${r.error}`);
      else if (r.degraded) console.log(`  ${r.id}: DEGRADED ${r.llmErrors.join("; ")}`);
      else if (!r.private) {
        console.log(`  ${r.id}: tp ${r.tp} fp ${r.fp} fn ${r.fn}`);
        if (r.falsePositives.length) console.log(`    FP: ${r.falsePositives.join("; ")}`);
        if (r.falseNegatives.length) console.log(`    FN: ${r.falseNegatives.join("; ")}`);
      }
    }
  }

  if (write && report.length > 0) {
    const models = llm.map((m) => `${m.provider}/${m.model}`).join(", ") || "none";
    const lines = [
      "# Extraction evaluation",
      "",
      `Generated by \`npm run eval:extraction -- --write\` on ${new Date().toLocaleDateString("en-CA")}.`,
      `Cases: ${cases.filter((c) => !c.private).length} public (apps/api/eval/extraction), ${cases.filter((c) => c.private).length} private (data/private, aggregate only).`,
      `LLM: ${models}. Matching: trigram ≥ ${env.TRIGRAM_MATCH_MIN}, vector ≥ ${env.VECTOR_MATCH_MIN}.`,
      "",
      "Precision and recall count only gold skills the taxonomy contains. Coverage is the share of gold skills the taxonomy contains; end-to-end recall counts all gold skills.",
      "",
      "| Mode | Precision | Recall | F1 | F1 95% interval | Coverage | End-to-end recall | Unsupported quotes | p50 | p95 | Tokens/resume | Cost per 1,000 resumes | Errors | Degraded |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      ...report.map(
        ({ mode, summary: s, results }) =>
          `| ${mode} | ${pct(s.precision)} | ${pct(s.recall)} | ${pct(s.f1)} | ${pctInterval(f1Interval(results))} | ${pct(s.coverage)} | ${pct(s.endToEndRecall)} | ${s.unsupportedQuotes === null ? "n/a" : pct(s.unsupportedQuotes)} | ${s.p50} ms | ${s.p95} ms | ${s.tokens} | $${(s.cost * 1000).toFixed(2)} | ${s.errors} | ${s.degraded} |`,
      ),
      "",
      "## How sure",
      "",
      "Intervals are 95% percentile bootstraps over resumes (4,000 resamples, fixed seed). Differences are paired: both modes are scored on the same resampled resumes. An interval that spans zero means this sample cannot tell the two modes apart.",
      "",
      "These figures are optimistic. The gold labels were written by the project author, and the matching thresholds and keyword rules were tuned on these same resumes: there is no separate tuning set. A fair comparison needs 30 or more resumes labelled by someone else, scored with the thresholds frozen beforehand.",
      "",
      ...report
        .filter(({ mode }) => mode !== "keyword")
        .flatMap(({ mode, results }) => {
          const keyword = report.find((r) => r.mode === "keyword");
          if (!keyword) return [];
          const d = f1Difference(results, keyword.results);
          return [
            `- ${mode} − keyword F1 on ${d.n} resumes: ${(d.point * 100 >= 0 ? "+" : "−") + Math.abs(d.point * 100).toFixed(1)} points (95% interval ${pointsInterval(d.interval)}).`,
          ];
        }),
      "",
      ...report.flatMap(({ mode, results }) => [
        `## ${mode}: errors per public case`,
        "",
        ...results
          .filter((r) => !r.private)
          .flatMap((r) => [
            `- **${r.id}**: ${r.error ? `error: ${r.error}` : `${r.tp} found, ${r.fp} wrong, ${r.fn} missed`}`,
            ...(r.falsePositives.length ? [`  - wrong: ${r.falsePositives.join("; ")}`] : []),
            ...(r.falseNegatives.length ? [`  - missed: ${r.falseNegatives.join("; ")}`] : []),
          ]),
        "",
      ]),
    ];
    writeFileSync(join(repoRoot, "docs/extraction-eval.md"), lines.join("\n"));
    console.log("wrote docs/extraction-eval.md");
  }

  await handle.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
