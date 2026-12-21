import { sql } from "drizzle-orm";
import { createDb } from "@careerpath/db";

const USAGE = `Usage: npm run latency -- [--days=30]
Reads finished resumes and plans from DATABASE_URL and prints how long they took.
Only counts and timings are printed, never resume or plan content.`;

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(USAGE);
  process.exit(0);
}
const days = Number(args.find((a) => a.startsWith("--days="))?.split("=")[1] ?? 30);
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");

const FIRST_RESULT_MS = 10 * 60_000;

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

const seconds = (ms: number) =>
  Number.isNaN(ms) ? "–" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

function row(name: string, values: number[]): string {
  const sorted = [...values].sort((a, b) => a - b);
  return `| ${name} | ${sorted.length} | ${seconds(quantile(sorted, 0.5))} | ${seconds(quantile(sorted, 0.95))} | ${seconds(sorted.at(-1) ?? NaN)} |`;
}

function reason(error: string): string {
  const e = error.toLowerCase();
  if (e.includes("out of quota")) return "every model out of quota";
  if (e.startsWith("skipped:")) return "skipped: cooling down or over budget";
  if (/\b429\b|rate limit|quota|tokens per (day|minute)|tpd|tpm/.test(e))
    return "rate limit or quota";
  if (/timeout|timed out|abort/.test(e)) return "timed out";
  if (/tool_use_failed|json_validate_failed|tool call|unavailable tool|no such tool/.test(e))
    return "bad tool call or JSON";
  if (e.startsWith("draft:")) return `draft fallback failed: ${reason(error.slice(6))}`;
  if (/\b5\d\d\b|overloaded|unavailable|econnreset|fetch failed/.test(e)) return "provider error";
  if (/step|max(imum)? steps|repairs/.test(e)) return "ran out of steps or repairs";
  return "other";
}

function tally(keys: string[]): string[] {
  const counts = new Map<string, number>();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  if (counts.size === 0) return ["| – | no recorded attempts | 0 |"];
  return [...counts].sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`);
}

const HEADER = ["| What | n | p50 | p95 | max |", "| --- | --- | --- | --- | --- |"];

async function main() {
  const { db, close } = createDb(databaseUrl!, { max: 1 });
  try {
    const resumes = await db.execute<{
      mode: string | null;
      degraded: boolean;
      wallMs: number;
      llmMs: number | null;
      matchMs: number | null;
      keywordMs: number | null;
    }>(sql`
      select mode,
             coalesce((stats->>'degraded')::boolean, false) as degraded,
             extract(epoch from completed_at - created_at) * 1000 as "wallMs",
             (timings->>'llm')::float as "llmMs",
             (timings->>'match')::float as "matchMs",
             (timings->>'keyword')::float as "keywordMs"
      from resumes
      where status = 'succeeded' and completed_at is not null
        and created_at > now() - make_interval(days => ${days})
    `);
    const resumeOutcomes = await db.execute<{ status: string; n: number }>(sql`
      select status::text, count(*)::int as n from resumes
      where created_at > now() - make_interval(days => ${days})
      group by status order by status
    `);
    const plans = await db.execute<{ mode: string; degraded: boolean; wallMs: number }>(sql`
      select mode::text, degraded,
             extract(epoch from completed_at - created_at) * 1000 as "wallMs"
      from plans
      where status = 'succeeded' and completed_at is not null
        and created_at > now() - make_interval(days => ${days})
    `);
    const fallbacks = await db.execute<{
      attempts: { model: string; error: string }[] | null;
      issues: { code: string }[];
    }>(sql`
      select trace->'attempts' as attempts, issues from plans
      where status = 'succeeded' and degraded
        and created_at > now() - make_interval(days => ${days})
    `);
    const planOutcomes = await db.execute<{ status: string; n: number }>(sql`
      select status::text, count(*)::int as n from plans
      where created_at > now() - make_interval(days => ${days})
      group by status order by status
    `);

    const r = resumes.rows.map((x) => ({ ...x, wallMs: Number(x.wallMs) }));
    const firstResult = r.filter((x) => x.wallMs <= FIRST_RESULT_MS);
    const p = plans.rows.map((x) => ({ ...x, wallMs: Number(x.wallMs) }));
    const pFirst = p.filter((x) => x.wallMs <= FIRST_RESULT_MS);
    const nums = (list: (number | null)[]) =>
      list.filter((v): v is number => v !== null).map(Number);

    const lines = [
      `# Production latency, last ${days} days (${new Date().toISOString().slice(0, 10)})`,
      "",
      "Upload or plan request to result, from the database timestamps: includes queue wait, a cold",
      "start if the server was asleep, and provider retries. Results that took over 10 minutes are",
      `left out of the end-to-end rows: those are later upgrades or sweeps, not the first answer (${r.length - firstResult.length} resumes, ${p.length - pFirst.length} plans).`,
      "",
      "## Resumes",
      "",
      ...HEADER,
      row(
        "Upload to skills, all",
        firstResult.map((x) => x.wallMs),
      ),
      row(
        "Upload to skills, with the LLM",
        firstResult.filter((x) => x.mode !== "keyword" && !x.degraded).map((x) => x.wallMs),
      ),
      row(
        "Upload to skills, keyword only or degraded",
        firstResult.filter((x) => x.mode === "keyword" || x.degraded).map((x) => x.wallMs),
      ),
      row("LLM call (in the worker)", nums(r.map((x) => x.llmMs))),
      row("Keyword pass (in the worker)", nums(r.map((x) => x.keywordMs))),
      row("Taxonomy matching (in the worker)", nums(r.map((x) => x.matchMs))),
      "",
      `Outcomes: ${resumeOutcomes.rows.map((o) => `${o.status} ${o.n}`).join(", ") || "none"}.`,
      "",
      "## Plans",
      "",
      ...HEADER,
      row(
        "Request to plan, all",
        pFirst.map((x) => x.wallMs),
      ),
      ...[...new Set(pFirst.map((x) => `${x.mode}${x.degraded ? " (degraded)" : ""}`))]
        .sort()
        .map((key) =>
          row(
            `Request to plan, ${key}`,
            pFirst
              .filter((x) => `${x.mode}${x.degraded ? " (degraded)" : ""}` === key)
              .map((x) => x.wallMs),
          ),
        ),
      "",
      `Outcomes: ${planOutcomes.rows.map((o) => `${o.status} ${o.n}`).join(", ") || "none"}.`,
      "",
      "## Why plans fell back to the rule-based planner",
      "",
      "| Model | Reason | Times |",
      "| --- | --- | --- |",
      ...tally(
        fallbacks.rows.flatMap((f) =>
          (f.attempts ?? []).map((a) => `${a.model} | ${reason(a.error)}`),
        ),
      ),
      "",
      `Validator issues left on those plans: ${
        Object.entries(
          fallbacks.rows
            .flatMap((f) => f.issues ?? [])
            .reduce<Record<string, number>>(
              (n, i) => ({ ...n, [i.code]: (n[i.code] ?? 0) + 1 }),
              {},
            ),
        )
          .map(([code, n]) => `${code} ${n}`)
          .join(", ") || "none"
      }.`,
    ];
    console.log(lines.join("\n"));
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
