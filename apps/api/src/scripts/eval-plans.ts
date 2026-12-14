import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";
import { sql } from "drizzle-orm";
import type { PlanMode } from "@careerpath/contracts";
import { createDb } from "@careerpath/db";
import { substitutionGroups } from "@careerpath/data/groups";
import { loadEnv } from "../config/env";
import { configurePrices } from "../modules/llm/cost";
import { createCareerRepository } from "../modules/career/career.repository";
import { createCareerService } from "../modules/career/career.service";
import { buildContext, buildScope } from "../modules/plans/context";
import { runPlanner, type PlanOutcome } from "../modules/plans/runner";
import { noopTracer } from "../modules/plans/tracer";
import type { LlmCandidate } from "../modules/resumes/extraction/llm";
import { evalModels } from "./eval-models";
import { bootstrap, pctInterval, pointsInterval, wilson } from "./stats";

const START: Record<string, string> = {
  "android-dev": "mobile-developer",
  "backend-java": "backend-developer",
  "data-engineer": "data-engineer",
  "devops-sre": "devops-engineer",
  "frontend-react": "frontend-developer",
  "it-support": "it-support-specialist",
  "ml-engineer": "ml-engineer",
  "qa-automation": "test-automation-engineer",
};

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

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

type Row = {
  caseId: string;
  from: string;
  target: string;
  mode: PlanMode;
  outcome: PlanOutcome;
  ms: number;
  required: number;
  scheduled: number;
  deferred: number;
  grounding: number;
  ordering: number | null;
  budget: number;
  perSkill: number | null;
};

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
  const modes = (flag("modes") ?? "baseline,oneshot,draft,agent").split(",") as PlanMode[];
  const caseFilter = flag("cases")?.split(",");
  const weeks = Number(flag("weeks") ?? 8);
  const hoursPerWeek = Number(flag("hours") ?? 8);
  const write = args.includes("--write");
  const show = args.includes("--show");
  const level = flag("seniority") as "junior" | "mid" | "senior" | "lead" | undefined;

  const env = loadEnv();
  configurePrices(env.LLM_PRICES);
  const handle = createDb(env.DATABASE_URL);
  const groupLabels = new Map(substitutionGroups.map((g) => [g.slug, g.label]));
  const career = createCareerService({
    repo: createCareerRepository(handle.db),
    groupLabel: (s) => groupLabels.get(s) ?? s,
  });

  const pacer = tokenPacer(Number(flag("tpm") ?? 7000));
  const pacing: LanguageModelMiddleware = {
    specificationVersion: "v4",
    wrapGenerate: async ({ doGenerate }) => {
      await pacer.wait();
      for (let attempt = 0; ; attempt++) {
        try {
          const result = await doGenerate();
          pacer.record(
            (result.usage.inputTokens.total ?? 0) + (result.usage.outputTokens.total ?? 0),
          );
          return result;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status !== 429 || attempt >= 3) throw err;
          await sleep(60_000);
        }
      }
    },
  };
  const models: LlmCandidate[] = evalModels(env, args).map((m) => ({
    ...m,
    languageModel: wrapLanguageModel({ model: m.languageModel as never, middleware: pacing }),
  }));
  if (modes.some((m) => m !== "baseline") && models.length === 0)
    throw new Error("No LLM configured; set GROQ_API_KEY or GEMINI_API_KEY");

  const repoRoot = resolve(process.cwd(), "../..");
  const gold = JSON.parse(
    readFileSync(join(process.cwd(), "eval/extraction/gold.json"), "utf8"),
  ) as Record<string, string[]>;

  const rows: Row[] = [];
  for (const [caseId, labels] of Object.entries(gold)) {
    if (caseFilter && !caseFilter.includes(caseId)) continue;
    const from = START[caseId];
    if (!from) continue;
    const wanted = labels.filter((l) => !l.startsWith("!")).flatMap((l) => l.split("|"));
    const found = await handle.db.execute<{ id: number }>(sql`
      select id from skills where retired_at is null
      and label in (select json_array_elements_text(${JSON.stringify(wanted)}::json))
    `);
    const profile = {
      ...(await career.profileFromSkills(found.rows.map((r) => r.id))),
      ...(level ? { seniority: { level, years: null, basis: "title" as const } } : {}),
    };
    const start = await career.role(from);
    const target = start.next.find((n) => !n.isEntryLevel)!.slug;
    const ctx = await buildContext(career, profile, { from, target, weeks, hoursPerWeek });
    const scope = await buildScope(ctx);
    const importance = new Map(scope.required.map((r) => [r.key, r.importance]));

    for (const mode of modes) {
      const started = Date.now();
      const outcome = await runPlanner(ctx, { mode, models, tracer: noopTracer });
      const ms = Date.now() - started;
      if (show) {
        const b = outcome.body;
        console.log(`\n## ${caseId} (${mode}${outcome.degraded ? ", degraded" : ""})`);
        console.log(`Route: ${b.path.map((r) => r.title).join(" → ")}`);
        console.log(`Summary: ${b.summary}`);
        for (const w of b.weeks)
          console.log(
            `Week ${w.week} (${w.hours} h, ${w.skills.map((k) => k.label).join(", ")}): ${w.tasks.join(" / ")}`,
          );
        if (b.deferred.length) console.log(`Later: ${b.deferred.map((d) => d.label).join(", ")}`);
      }
      const weekOf = new Map<number, number>();
      for (const w of outcome.body.weeks)
        for (const s of w.skills) if (!weekOf.has(s.skillId)) weekOf.set(s.skillId, w.week);
      const deferredIds = new Set(outcome.body.deferred.map((d) => d.skillId));
      let scheduled = 0;
      let deferred = 0;
      const firstWeek: { importance: number; week: number }[] = [];
      for (const r of scope.required) {
        const weeksHit = r.options.map((id) => weekOf.get(id)).filter((w) => w !== undefined);
        if (weeksHit.length > 0) {
          scheduled++;
          firstWeek.push({ importance: importance.get(r.key)!, week: Math.min(...weeksHit) });
        } else if (r.options.some((id) => deferredIds.has(id))) deferred++;
      }
      let concordant = 0;
      let pairs = 0;
      for (let i = 0; i < firstWeek.length; i++)
        for (let j = i + 1; j < firstWeek.length; j++) {
          const a = firstWeek[i]!;
          const b = firstWeek[j]!;
          if (a.importance === b.importance || a.week === b.week) continue;
          pairs++;
          if (a.importance > b.importance === a.week < b.week) concordant++;
        }
      const grounding = outcome.firstIssues.filter(
        (i) => i.code === "unknown_skill" || i.code === "already_known",
      ).length;
      const hours = outcome.body.weeks.reduce((n, w) => n + w.hours, 0);
      rows.push({
        caseId,
        from,
        target,
        mode,
        outcome,
        ms,
        required: scope.required.length,
        scheduled,
        deferred,
        grounding,
        ordering: pairs ? concordant / pairs : null,
        budget: hours / (weeks * hoursPerWeek),
        perSkill: weekOf.size ? hours / weekOf.size : null,
      });
      console.log(
        `${caseId.padEnd(15)} ${mode.padEnd(9)} ${outcome.degraded ? "DEGRADED " : "ok       "} first-try ${outcome.firstTryValid ? "valid  " : "invalid"} required ${scope.required.length} scheduled ${scheduled} deferred ${deferred} grounding-errors ${grounding} calls ${outcome.usage.llmCalls} tokens ${outcome.usage.inputTokens + outcome.usage.outputTokens} ${(ms / 1000).toFixed(1)}s${outcome.rescuedBy ? ` rescued-by ${outcome.rescuedBy}` : ""}${outcome.firstIssues.length ? ` first issues: ${[...new Set(outcome.firstIssues.map((i) => i.code))].join(",")}` : ""}${outcome.attempts.length ? ` errors: ${outcome.attempts.map((a) => a.error.slice(0, 80)).join(" | ")}` : ""}`,
      );
    }
  }

  const summary = modes.map((mode) => {
    const list = rows.filter((r) => r.mode === mode);
    const ordering = list.map((r) => r.ordering).filter((o): o is number => o !== null);
    const required = list.reduce((n, r) => n + r.required, 0) || 1;
    return {
      mode,
      n: list.length,
      valid: mean(list.map((r) => (r.outcome.degraded ? 0 : 1))),
      firstTry: mean(list.map((r) => (r.outcome.firstTryValid ? 1 : 0))),
      grounding: mean(list.map((r) => r.grounding)),
      scheduled: list.reduce((n, r) => n + r.scheduled, 0) / required,
      deferred: list.reduce((n, r) => n + r.deferred, 0) / required,
      ordering: mean(ordering),
      budget: mean(list.map((r) => r.budget)),
      repairs: mean(list.map((r) => r.outcome.usage.repairs)),
      autoDeferred: mean(list.map((r) => r.outcome.usage.autoDeferred)),
      perSkill: mean(list.map((r) => r.perSkill).filter((h): h is number => h !== null)),
      calls: mean(list.map((r) => r.outcome.usage.llmCalls)),
      tokens: mean(list.map((r) => r.outcome.usage.inputTokens + r.outcome.usage.outputTokens)),
      cost: mean(list.map((r) => r.outcome.usage.costUsd)),
      seconds: median(list.map((r) => r.ms / 1000)),
    };
  });

  const reportPath = join(repoRoot, "docs/plan-eval.md");
  const kept = keptSections(existsSync(reportPath) ? readFileSync(reportPath, "utf8") : "");
  const model = models[0] ? `${models[0].provider} \`${models[0].model}\`` : "none";
  const lines = [
    "# Plan evaluation",
    "",
    `Generated by \`npm run eval:plans -- --write\` on ${new Date().toLocaleDateString("en-CA")}. Model: ${model}.`,
    `Cases: the ${new Set(rows.map((r) => r.caseId)).size} fictional resumes of the extraction eval, each with its gold skills as the profile, its own role as the start, and that role's strongest next move as the target. Budget: ${weeks} weeks at ${hoursPerWeek} hours.`,
    "",
    "| Mode | Cases | Valid plan | Valid first try | Grounding errors in first draft | Essentials scheduled | Essentials deferred | Important first | Budget used | Hours per scheduled skill | Repairs | Auto-deferred | LLM calls | Tokens | Cost per 1,000 plans | Median time |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...summary.map(
      (s) =>
        `| ${s.mode} | ${s.n} | ${pct(s.valid)} | ${pct(s.firstTry)} | ${s.grounding.toFixed(2)} | ${pct(s.scheduled)} | ${pct(s.deferred)} | ${pct(s.ordering)} | ${pct(s.budget)} | ${s.perSkill.toFixed(1)} | ${s.repairs.toFixed(2)} | ${s.autoDeferred.toFixed(2)} | ${s.calls.toFixed(1)} | ${Math.round(s.tokens)} | $${(s.cost * 1000).toFixed(2)} | ${s.seconds.toFixed(1)} s |`,
    ),
    "",
    "Valid plan: passed the validator (otherwise the baseline is served, marked degraded). Grounding errors: skills in the first draft that were not in the gap data or that the person already has. Essentials scheduled or deferred: share of the target's open essential requirements. Important first: share of pairs of scheduled essentials where the more important one starts earlier.",
    "",
    "## Reading it",
    "",
    "- A degraded row shows the baseline plan that was served in its place.",
    "- Each skill needs at least 6 hours (3 if transferable), with a week's hours split evenly among its skills; essentials that do not fit are deferred, never squeezed in.",
    "- One-shot has no repair round: a draft in the wrong JSON shape, with skills short of hours or with essentials left out is final, so it is a floor for the model, not the production path.",
    "- Draft gets the same data as one-shot, fetched in code, then up to two repair rounds with the validator's issues, and the same auto-defer as the agent: the fair comparison for the agent's tool loop.",
    ...agentNotes(rows),
    ...uncertainty(rows, modes),
    "",
    ...kept,
    "## Cases",
    "",
    "| Case | Start → target | Open essentials | " +
      modes.map((m) => `${m} scheduled / deferred`).join(" | ") +
      " |",
    "| --- | --- | --- | " + modes.map(() => "---").join(" | ") + " |",
    ...[...new Set(rows.map((r) => r.caseId))].map((c) => {
      const list = rows.filter((r) => r.caseId === c);
      const first = list[0]!;
      return `| ${c} | ${first.from} → ${first.target} | ${first.required} | ${modes
        .map((m) => {
          const r = list.find((x) => x.mode === m);
          return r
            ? `${r.scheduled} / ${r.deferred}${r.outcome.degraded ? " (degraded)" : ""}`
            : "";
        })
        .join(" | ")} |`;
    }),
    "",
  ];
  console.log(lines.join("\n"));
  if (write) {
    writeFileSync(reportPath, lines.join("\n"));
    console.log("wrote docs/plan-eval.md");
  }
  await handle.close();
}

const GENERATED_SECTIONS = new Set(["Reading it", "Cases"]);

function keptSections(report: string): string[] {
  const out: string[] = [];
  let keep = false;
  for (const line of report.split("\n")) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) keep = !GENERATED_SECTIONS.has(heading[1]!.trim());
    if (keep) out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.length ? [...out, ""] : [];
}

function scheduledShare(list: Row[]): number {
  const required = list.reduce((n, r) => n + r.required, 0);
  return required === 0 ? 0 : list.reduce((n, r) => n + r.scheduled, 0) / required;
}

function uncertainty(rows: Row[], modes: PlanMode[]): string[] {
  const lines = [
    "- How sure: valid-plan intervals are 95% Wilson; essentials-scheduled intervals and differences are 95% bootstrap over cases, paired on the same cases.",
  ];
  for (const mode of modes) {
    const list = rows.filter((r) => r.mode === mode);
    if (!list.length) continue;
    const valid = list.filter((r) => !r.outcome.degraded).length;
    lines.push(
      `  - ${mode}: valid ${valid}/${list.length} (${pctInterval(wilson(valid, list.length))}); essentials scheduled ${(scheduledShare(list) * 100).toFixed(1)}% (${pctInterval(bootstrap(list.length, (ix) => scheduledShare(ix.map((i) => list[i]!))))}).`,
    );
  }
  for (const [a, b] of [
    ["agent", "draft"],
    ["agent", "baseline"],
    ["draft", "baseline"],
  ] as const) {
    const pairs = rows
      .filter((r) => r.mode === a)
      .map((r) => [r, rows.find((x) => x.mode === b && x.caseId === r.caseId)] as const)
      .filter((p): p is readonly [Row, Row] => !!p[1]);
    if (!pairs.length) continue;
    const diff = (ix: number[]) =>
      scheduledShare(ix.map((i) => pairs[i]![0])) - scheduledShare(ix.map((i) => pairs[i]![1]));
    const point = diff(pairs.map((_, i) => i));
    lines.push(
      `  - ${a} − ${b}, essentials scheduled: ${point >= 0 ? "+" : "−"}${Math.abs(point * 100).toFixed(1)} points (${pointsInterval(bootstrap(pairs.length, diff))}).`,
    );
  }
  return lines;
}

function agentNotes(rows: Row[]): string[] {
  const notes: string[] = [];
  for (const [mode, label] of [
    ["draft", "Draft + repair"],
    ["agent", "The agent"],
  ] as const) {
    const list = rows.filter((r) => r.mode === mode);
    if (!list.length) continue;
    const valid = list.filter((r) => !r.outcome.degraded).length;
    const firstTry = list.filter((r) => r.outcome.firstTryValid).length;
    const autoDeferred = list.reduce((n, r) => n + r.outcome.usage.autoDeferred, 0);
    const rescued = list.filter((r) => r.outcome.rescuedBy === "draft").length;
    notes.push(
      `- ${label} served a valid plan in ${valid} of ${list.length} cases, ${firstTry} on the first draft; validator feedback fixed the rest${autoDeferred ? `, with auto-defer needed for ${autoDeferred} skill${autoDeferred === 1 ? "" : "s"}` : ""}${rescued ? `; a draft-and-repair fallback rescued ${rescued}` : ""}.`,
    );
  }
  if (!notes.length) return [];
  const grounding = rows.reduce((n, r) => n + r.grounding, 0);
  return [
    ...notes,
    grounding
      ? `- ${grounding} first-draft skill${grounding === 1 ? " was" : "s were"} outside the gap data or already held; the validator rejects them.`
      : "- No first draft in any mode used a skill outside the gap data or one the person already has.",
  ];
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
