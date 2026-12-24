import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { parse } from "csv-parse/sync";
import { createDb, type Database } from "@careerpath/db";
import { embedTexts, EMBEDDING_MODEL } from "@careerpath/data/embed";
import { normalizeAlias } from "@careerpath/data/normalize";
import { loadEnv } from "../config/env";
import { loadDictionary, scanKeywords } from "../modules/resumes/extraction/keyword";
import { createMatcher, matchVariants } from "../modules/resumes/extraction/matcher";
import { createLlmReranker } from "../modules/resumes/extraction/rerank";
import { evalModels } from "./eval-models";
import { cached } from "./llm-cache";
import { dataRawDir } from "../modules/resumes/extraction/runtime";
import { bootstrap, pctInterval } from "./stats";

const SUBSETS = ["tech", "house"] as const;
const NO_LABEL = new Set(["LABEL NOT PRESENT", "UNDERSPECIFIED"]);
const K = 10;

type Row = { sentence: string; span: string; sub_span: string; label: string };
type Unit = { input: string; gold: Set<string> };
type Ranker = (inputs: string[]) => Promise<number[][]>;

const PUBLISHED: Record<(typeof SUBSETS)[number], [string, number, number, number][]> = {
  tech: [
    ["Decorte et al. 2022, best", 0.326, 31.71, 39.09],
    ["Clavié & Soulié 2023, similarity only (e5-large-v2)", NaN, NaN, 58.66],
    ["Clavié & Soulié 2023, GPT-3.5 rerank of similarity", NaN, NaN, 47.15],
    ["Clavié & Soulié 2023, GPT-4 rerank, best", NaN, NaN, 68.94],
  ],
  house: [
    ["Decorte et al. 2022, best", 0.299, 30.82, 38.69],
    ["Clavié & Soulié 2023, similarity only (e5-large-v2)", NaN, NaN, 43.73],
    ["Clavié & Soulié 2023, classifiers only", NaN, NaN, 46.47],
    ["Clavié & Soulié 2023, GPT-4 rerank, best", NaN, NaN, 61.02],
  ],
};

function readRows(dir: string, subset: string, split: string): Row[] {
  const file = join(dir, `${subset}-${split}.csv`);
  if (!existsSync(file))
    throw new Error(
      `${file} is missing. Download test.csv from https://huggingface.co/datasets/TechWolf/skill-extraction-${subset} (CC BY 4.0) and save it as ${subset}-test.csv.`,
    );
  return parse(readFileSync(file), { columns: true, skip_empty_lines: true }) as Row[];
}

async function goldIds(db: Database, labels: string[]): Promise<Map<string, number>> {
  const { rows } = await db.execute<{ label: string; id: number }>(sql`
    select distinct on (g.label) g.label, s.id
    from json_array_elements_text(${JSON.stringify(labels)}::json) as g(label)
    join skills s on s.retired_at is null and (
      lower(s.label) = lower(g.label)
      or s.id in (
        select a.skill_id from skill_aliases a
        where a.source in ('label', 'esco_alt') and a.alias_normalized = lower(g.label)
      )
    )
    order by g.label, (lower(s.label) = lower(g.label)) desc, (s.esco_uri is not null) desc, s.id
  `);
  return new Map(rows.map((r) => [r.label, r.id]));
}

function units(rows: Row[], level: "span" | "sentence"): Unit[] {
  const by = new Map<string, Set<string>>();
  for (const r of rows) {
    if (NO_LABEL.has(r.label)) continue;
    const key = level === "span" ? `${r.sentence}\u0000${r.span}` : r.sentence;
    by.set(key, (by.get(key) ?? new Set()).add(r.label));
  }
  return [...by].map(([key, gold]) => ({
    input: level === "span" ? key.split("\u0000")[1]! : key,
    gold,
  }));
}

function score(ranked: number[], gold: Set<number>, goldCount: number) {
  const top = ranked.slice(0, K);
  const hits = (k: number) => top.slice(0, k).filter((id) => gold.has(id)).length;
  const first = top.findIndex((id) => gold.has(id));
  return {
    rp5: hits(5) / Math.min(5, goldCount),
    rp10: hits(10) / Math.min(10, goldCount),
    rr: first >= 0 ? 1 / (first + 1) : 0,
  };
}

function vectorRanker(db: Database, raw: string): Ranker {
  return async (inputs) => {
    const vectors = await embedTexts(raw, inputs);
    const out: number[][] = [];
    for (const v of vectors) {
      const { rows } = await db.execute<{ id: number }>(sql`
        select s.id from skills s
        where s.retired_at is null and s.embedding is not null and s.embedding_model = ${EMBEDDING_MODEL}
        order by s.embedding <=> ${`[${v.join(",")}]`}::vector
        limit ${K}
      `);
      out.push(rows.map((r) => r.id));
    }
    return out;
  };
}

async function aliasIds(db: Database, input: string): Promise<number[]> {
  const variants = matchVariants(input);
  if (variants.length === 0) return [];
  const { rows } = await db.execute<{ id: number }>(sql`
    select s.id from skill_aliases a join skills s on s.id = a.skill_id and s.retired_at is null
    where a.alias_normalized in (select json_array_elements_text(${JSON.stringify(variants)}::json))
    group by s.id order by max(a.confidence) desc, s.id limit ${K}
  `);
  return rows.map((r) => r.id);
}

async function trigramIds(db: Database, input: string, min: number): Promise<number[]> {
  const key = normalizeAlias(input);
  if (key.length < 4) return [];
  const { rows } = await db.execute<{ id: number }>(sql`
    select s.id from skill_aliases a join skills s on s.id = a.skill_id and s.retired_at is null
    where a.alias_normalized % ${key} and a.source <> 'esco_hidden'
      and similarity(a.alias_normalized, ${key}) >= ${min}::real
    group by s.id order by max(similarity(a.alias_normalized, ${key}) * a.confidence) desc, s.id
    limit ${K}
  `);
  return rows.map((r) => r.id);
}

function merge(...lists: number[][]): number[] {
  const out: number[] = [];
  for (const list of lists) for (const id of list) if (!out.includes(id)) out.push(id);
  return out.slice(0, K);
}

async function main() {
  const env = loadEnv();
  const modelLabel = EMBEDDING_MODEL.replace(/^Xenova\//, "");
  const split = process.argv.includes("--validation") ? "validation" : "test";
  const write = process.argv.includes("--write");
  if (write && split !== "test") throw new Error("--write reports the test split only");
  const raw = dataRawDir(env);
  const dir = join(raw, "techwolf");
  const { db, close } = createDb(env.DATABASE_URL, { max: 2 });
  const embed = (texts: string[]) => embedTexts(raw, texts);
  const reranking = env.LLM_RERANK || process.argv.includes("--rerank");
  const rerankErrors: string[] = [];
  const rerankModels = reranking
    ? cached(evalModels(env, process.argv.slice(2)), join(raw, "llm-cache", "rerank"), 7000)
    : [];
  const production = createMatcher({
    db,
    embed,
    trigramMin: env.TRIGRAM_MATCH_MIN,
    vectorMin: env.VECTOR_MATCH_MIN,
    rerank: reranking
      ? {
          rerank: createLlmReranker(() => rerankModels, {
            onError: (c, err) => {
              rerankErrors.push(`${c.model}: ${err instanceof Error ? err.message : String(err)}`);
            },
          }),
          floor: env.RERANK_FLOOR,
          candidates: env.RERANK_CANDIDATES,
        }
      : undefined,
  });
  const deployedName = reranking
    ? `CareerPath matcher with LLM reranking (one answer: alias, then trigram ≥ ${env.TRIGRAM_MATCH_MIN}, then ${rerankModels[0]?.model ?? "LLM"} picks among the top ${env.RERANK_CANDIDATES} vector candidates ≥ ${env.RERANK_FLOOR})`
    : `CareerPath matcher as deployed (one answer: alias, then trigram ≥ ${env.TRIGRAM_MATCH_MIN}, then vector ≥ ${env.VECTOR_MATCH_MIN})`;
  const vector = vectorRanker(db, raw);
  const dictionary = await loadDictionary(db);

  const spanMethods: [string, Ranker][] = [
    [
      deployedName,
      async (inputs) => {
        const found = await production(inputs);
        if (rerankErrors.length > 0)
          throw new Error(`reranking failed, so the answers fell back: ${rerankErrors[0]}`);
        lastTiers = inputs.map((i) => found.get(i)?.tier ?? "none");
        return inputs.map((i) => {
          const m = found.get(i);
          return m?.skillId ? [m.skillId] : [];
        });
      },
    ],
    [`Vector similarity only (${modelLabel}, top 10)`, vector],
    [
      "CareerPath tiers as a ranked list (alias, trigram, then vector)",
      async (inputs) => {
        const vectors = await vector(inputs);
        const out: number[][] = [];
        for (const [i, input] of inputs.entries())
          out.push(
            merge(
              await aliasIds(db, input),
              await trigramIds(db, input, env.TRIGRAM_MATCH_MIN),
              vectors[i]!,
            ),
          );
        return out;
      },
    ],
  ];
  const sentenceMethods: [string, Ranker][] = [
    [`Vector similarity of the whole sentence (${modelLabel}, top 10)`, vector],
    [
      "CareerPath keyword tagger, then vector similarity to fill the list",
      async (inputs) => {
        const vectors = await vector(inputs);
        return inputs.map((input, i) =>
          merge(
            scanKeywords(input, dictionary)
              .sort((a, b) => b.confidence - a.confidence || a.start - b.start)
              .map((h) => h.skillId),
            vectors[i]!,
          ),
        );
      },
    ],
  ];

  const lines: string[] = [
    "# Skill linking on a public benchmark",
    "",
    `Generated by \`npm run eval:linking -- --write\` on ${new Date().toLocaleDateString("en-CA")}. ${reranking ? "The deployed matcher's last step asks an LLM; every other row uses no LLM." : "No LLM is used."}`,
    "",
    "Data: the TECH and HOUSE test sets of Decorte et al. (2022), SkillSpan job-posting sentences whose skill spans were labelled by hand with ESCO v1.1.0 skills ([TechWolf/skill-extraction-tech](https://huggingface.co/datasets/TechWolf/skill-extraction-tech), [TechWolf/skill-extraction-house](https://huggingface.co/datasets/TechWolf/skill-extraction-house), CC BY 4.0). Rows labelled LABEL NOT PRESENT or UNDERSPECIFIED are left out. The thresholds were set long before this benchmark was used and were not changed for it.",
    "",
    "Metrics: macro-averaged R-Precision at k (RP@k: correct labels in the top k divided by min(k, number of gold labels)) and the mean reciprocal rank of the first correct label, with 95% bootstrap intervals over evaluation units. Gold labels are mapped to the CareerPath taxonomy (ESCO v1.2.1) by exact label; a gold label that cannot be mapped stays in the gold set and can never be found, so it counts against CareerPath.",
    "",
    "Two units are reported because the papers do not say exactly how their units were formed. Decorte et al. rank skills for a sentence; Clavié & Soulié describe matching a text span. Span level asks the matcher's real question: which ESCO skill is this mention? Sentence level gives the whole sentence, with all its labels as gold.",
    "",
  ];

  let single = "";
  let lastTiers: string[] = [];
  for (const subset of SUBSETS) {
    const rows = readRows(dir, subset, split);
    const labels = [...new Set(rows.map((r) => r.label).filter((l) => !NO_LABEL.has(l)))];
    const ids = await goldIds(db, labels);
    const mapped = labels.filter((l) => ids.has(l)).length;
    lines.push(
      `## ${subset.toUpperCase()}`,
      "",
      `${labels.length} distinct gold labels, ${mapped} (${((mapped / labels.length) * 100).toFixed(1)}%) found in the CareerPath taxonomy by exact label.`,
      "",
    );
    for (const [level, methods] of [
      ["span", spanMethods],
      ["sentence", sentenceMethods],
    ] as const) {
      const list = units(rows, level);
      const golds = list.map((u) => ({
        ids: new Set(
          [...u.gold].map((g) => ids.get(g)).filter((x): x is number => x !== undefined),
        ),
        count: u.gold.size,
      }));
      lines.push(
        `### ${level === "span" ? "Span level" : "Sentence level"} (${list.length} units)`,
        "",
        "| Method | MRR | RP@5 | RP@10 | RP@10 95% interval |",
        "| --- | --- | --- | --- | --- |",
      );
      for (const [name, rank] of methods) {
        const ranked = await rank(list.map((u) => u.input));
        const scores = ranked.map((r, i) => score(r, golds[i]!.ids, golds[i]!.count));
        const mean = (f: (s: (typeof scores)[number]) => number, idx = scores.map((_, i) => i)) =>
          idx.reduce((n, i) => n + f(scores[i]!), 0) / (idx.length || 1);
        const interval = bootstrap(scores.length, (idx) => mean((s) => s.rp10, idx));
        lines.push(
          `| ${name} | ${mean((s) => s.rr).toFixed(3)} | ${(mean((s) => s.rp5) * 100).toFixed(2)} | ${(mean((s) => s.rp10) * 100).toFixed(2)} | ${pctInterval(interval)} |`,
        );
        console.log(`${subset} ${level} ${name}: RP@10 ${(mean((s) => s.rp10) * 100).toFixed(2)}`);
        if (level === "span" && name === deployedName) {
          const answered = ranked.filter((r) => r.length > 0).length;
          const right = ranked.filter((r, i) => r.length > 0 && golds[i]!.ids.has(r[0]!)).length;
          const byTier = new Map<string, [number, number]>();
          ranked.forEach((r, i) => {
            if (r.length === 0) return;
            const t = lastTiers[i] ?? "none";
            const [ok, bad] = byTier.get(t) ?? [0, 0];
            byTier.set(t, golds[i]!.ids.has(r[0]!) ? [ok + 1, bad] : [ok, bad + 1]);
          });
          const tierText = [...byTier]
            .map(
              ([t, [ok, bad]]) =>
                `${t} ${ok} right, ${bad} wrong (${((ok / (ok + bad)) * 100).toFixed(0)}%)`,
            )
            .join("; ");
          const precision = right / (answered || 1);
          const recall = right / ranked.length;
          const f05 =
            precision + recall > 0 ? (1.25 * precision * recall) / (0.25 * precision + recall) : 0;
          console.log(
            `${subset} ${split} single answer: answered ${answered}/${ranked.length}, right ${right}, precision ${(precision * 100).toFixed(1)}%, recall ${(recall * 100).toFixed(1)}%, F0.5 ${(f05 * 100).toFixed(1)}`,
          );
          single = `The deployed matcher answers for ${answered} of ${ranked.length} spans (${((answered / ranked.length) * 100).toFixed(1)}%), and ${right} of those answers are correct (precision ${((right / (answered || 1)) * 100).toFixed(1)}%). It gives one answer or none by design, so RP@10 understates it; the ranked-list rows show what the same tiers find when allowed ten candidates. Answers by tier: ${tierText}.`;
        }
      }
      lines.push("");
      if (single) {
        lines.push(single, "");
        single = "";
      }
    }
    lines.push(
      "Published results on the same test set, for reference (their unit is not stated exactly; see above):",
      "",
      "| Method | MRR | RP@5 | RP@10 |",
      "| --- | --- | --- | --- |",
      ...PUBLISHED[subset].map(
        ([name, mrr, rp5, rp10]) =>
          `| ${name} | ${Number.isNaN(mrr) ? "–" : mrr.toFixed(3)} | ${Number.isNaN(rp5) ? "–" : rp5.toFixed(2)} | ${rp10.toFixed(2)} |`,
      ),
      "",
    );
  }

  lines.push(
    "## Reading it",
    "",
    '- Scoring is by exact taxonomy node. Some answers count as wrong although they mean the same thing, because the CareerPath taxonomy keeps one concept from two sources as two skills (for example ESCO "cyber security" and Wikidata "computer security"). Merging such duplicates is a taxonomy fix, not a matcher fix.',
    "- Span level is an easier task than sentence level, since the span is given. Compare span-level rows with each other, and the published rows with the sentence-level rows, which are closer to the published setting.",
    "- These test sets are for measurement only. Any change to thresholds or tiers must be chosen on the validation files (`*-validation.csv`), never on these.",
    `- The trigram threshold was raised from 0.6 to 0.8 on 2026-12-21. It was chosen on the validation files by F0.5 of single answers (precision counted twice), comparing 0.6, 0.7, 0.75, 0.8, a limit of one to three words per mention, and no trigram tier; 0.8 was best, by one or two spans over 0.75 and over no trigram tier. On these test files it took the deployed matcher's precision from 51.5% to 60.7% (TECH) and from 56.5% to 65.6% (HOUSE), while recall went from 27.2% to 26.6% and from 18.8% to 16.9%. On the 8 resumes, with identical cached LLM output, hybrid precision went from 91.7% to 92.3% and recall stayed at 94.3%.`,
    `- The embedding model changed from all-MiniLM-L6-v2 to gte-small on 2026-12-23, with the vector threshold moved from 0.82 to 0.92 for its score scale. bge-small-en-v1.5, e5-small-v2 and gte-small (all 384 dimensions) were compared on the validation files; gte-small had the best ranked-list and sentence-level RP@10 on both sets, and 0.92 the best F0.5 of single answers. It also held on the 8 resumes (hybrid F1 93.3% to 93.7%, identical cached LLM output) and the career evaluation. On these test files it alone took the deployed matcher from precision 60.7% and recall 26.6% to 55.4% and 33.7% (TECH), and from 65.6% and 16.9% to 58.1% and 25.3% (HOUSE): more answers, slightly less often right.`,
    `- 54 reviewed duplicate concepts were merged into their ESCO skill on the same day (\`packages/data/src/seed/merges.ts\`; for example Wikidata "computer security" into ESCO "cyber security"), chosen from the taxonomy itself, not from these files. With gte-small, the merges took the deployed matcher to precision 59.0% and recall 36.2% (TECH) and 60.1% and 26.9% (HOUSE).`,
    `- 20 more merges followed on 2026-12-23 (74 in all): nouns that ESCO phrases as activities, such as "object-oriented programming" into "use object-oriented programming". With them the deployed matcher reaches precision 60.7% and recall 37.1% (TECH) and 61.1% and 27.1% (HOUSE).`,
    `- An LLM reranker was tried on the validation files and not deployed: the model picks one of the top five vector candidates or none (\`LLM_RERANK\`, off). gpt-oss-20b at candidate floors 0.85, 0.88 and 0.92 and gpt-oss-120b at 0.85 gave mean single-answer F0.5 54.2, 52.8, 58.9 and 55.7, against 59.5 without it. The models rarely answer none, so recall rises and precision falls, as Clavié & Soulié found for weaker rerankers. On 2026-12-24 gemini-3.5-flash-lite at 0.85 gave 59.65 against 59.45 (precision 66.7% and 58.9% against 64.2% and 71.0%), and on the 8 resumes, with identical cached extraction, hybrid F1 went from 94.4% to 95.5%. That passes the rule set beforehand by 0.2 points, within noise, and the test run failed on Gemini overload errors, so it stays off: when the model is busy the matcher falls back anyway, and the gain does not justify a call per resume.`,
    "",
  );
  const text = lines.join("\n");
  if (write) {
    const out = resolve(process.cwd(), "../../docs/linking-eval.md");
    writeFileSync(out, text);
    console.log(`wrote ${out}`);
  } else console.log(`\n${text}`);
  await close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
