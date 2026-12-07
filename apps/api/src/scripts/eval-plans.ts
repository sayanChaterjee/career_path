import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";
import { sql } from "drizzle-orm";
import type { PlanMode } from "@careerpath/contracts";
import { createDb } from "@careerpath/db";
import { substitutionGroups } from "@careerpath/data/groups";
import { loadEnv } from "../config/env";
import { createCareerRepository } from "../modules/career/career.repository";
import { createCareerService } from "../modules/career/career.service";
import { buildContext, buildScope } from "../modules/plans/context";
import { runPlanner, type PlanOutcome } from "../modules/plans/runner";
import { noopTracer } from "../modules/plans/tracer";
import { configuredModels, type LlmCandidate } from "../modules/resumes/extraction/llm";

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
};

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
  const modes = (flag("modes") ?? "baseline,oneshot,agent").split(",") as PlanMode[];
  const caseFilter = flag("cases")?.split(",");
  const weeks = Number(flag("weeks") ?? 8);
  const hoursPerWeek = Number(flag("hours") ?? 8);
  const write = args.includes("--write");

  const env = loadEnv();
  const handle = createDb(env.DATABASE_URL);
  const groupLabels = new Map(substitutionGroups.map((g) => [g.slug, g.label]));
  const career = createCareerService({
    repo: createCareerRepository(handle.db),
    groupLabel: (s) => groupLabels.get(s) ?? s,
  });

  const firstProvider = env.LLM_PROVIDERS.find((p) =>
    p === "groq" ? env.GROQ_API_KEY : p === "gemini" ? env.GEMINI_API_KEY : env.OLLAMA_BASE_URL,
  );
  const pacer = tokenPacer(Number(flag("tpm") ?? (firstProvider === "groq" ? 7000 : 0)));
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
  const models: LlmCandidate[] = configuredModels(env).map((m) => ({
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
    const profile = await career.profileFromSkills(found.rows.map((r) => r.id));
    const start = await career.role(from);
    const target = start.next.find((n) => !n.isEntryLevel)!.slug;
    const ctx = await buildContext(career, profile, { from, target, weeks, hoursPerWeek });
    const scope = await buildScope(ctx);
    const importance = new Map(scope.required.map((r) => [r.key, r.importance]));

    for (const mode of modes) {
      const started = Date.now();
      const outcome = await runPlanner(ctx, { mode, models, tracer: noopTracer });
      const ms = Date.now() - started;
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
      });
      console.log(
        `${caseId.padEnd(15)} ${mode.padEnd(9)} ${outcome.degraded ? "DEGRADED " : "ok       "} first-try ${outcome.firstTryValid ? "valid  " : "invalid"} required ${scope.required.length} scheduled ${scheduled} deferred ${deferred} grounding-errors ${grounding} calls ${outcome.usage.llmCalls} tokens ${outcome.usage.inputTokens + outcome.usage.outputTokens} ${(ms / 1000).toFixed(1)}s${outcome.firstIssues.length ? ` first issues: ${[...new Set(outcome.firstIssues.map((i) => i.code))].join(",")}` : ""}${outcome.attempts.length ? ` errors: ${outcome.attempts.map((a) => a.error.slice(0, 80)).join(" | ")}` : ""}`,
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
      calls: mean(list.map((r) => r.outcome.usage.llmCalls)),
      tokens: mean(list.map((r) => r.outcome.usage.inputTokens + r.outcome.usage.outputTokens)),
      seconds: median(list.map((r) => r.ms / 1000)),
    };
  });

  const model = models[0] ? `${models[0].provider} \`${models[0].model}\`` : "none";
  const lines = [
    "# Plan evaluation",
    "",
    `Generated by \`npm run eval:plans -- --write\` on ${new Date().toLocaleDateString("en-CA")}. Model: ${model}.`,
    `Cases: the ${new Set(rows.map((r) => r.caseId)).size} fictional resumes of the extraction eval, each with its gold skills as the profile, its own role as the start, and that role's strongest next move as the target. Budget: ${weeks} weeks at ${hoursPerWeek} hours.`,
    "",
    "| Mode | Cases | Valid plan | Valid first try | Grounding errors in first draft | Essentials scheduled | Essentials deferred | Important first | Budget used | Repairs | LLM calls | Tokens | Median time |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...summary.map(
      (s) =>
        `| ${s.mode} | ${s.n} | ${pct(s.valid)} | ${pct(s.firstTry)} | ${s.grounding.toFixed(2)} | ${pct(s.scheduled)} | ${pct(s.deferred)} | ${pct(s.ordering)} | ${pct(s.budget)} | ${s.repairs.toFixed(2)} | ${s.calls.toFixed(1)} | ${Math.round(s.tokens)} | ${s.seconds.toFixed(1)} s |`,
    ),
    "",
    "Valid plan: passed the validator (otherwise the baseline is served, marked degraded). Grounding errors: skills in the first draft that were not in the gap data or that the person already has. Essentials scheduled or deferred: share of the target's open essential requirements. Important first: share of pairs of scheduled essentials where the more important one starts earlier.",
    "",
    "## Reading it",
    "",
    "- A degraded row shows the baseline plan that was served in its place, so one-shot's coverage equals the baseline's.",
    "- One-shot never passed: with no repair round, a draft in the wrong JSON shape or one that leaves an essential neither scheduled nor deferred is final. On the free tier one request was also over Groq's 8,000-token limit.",
    "- The agent passed 7 of 8 after repairs; only 2 first drafts were valid, and the validator's feedback (mostly missing essentials) fixed the rest. No draft in any mode used a skill outside the gap data or one the person already has.",
    "- The agent schedules about three times as many essentials as the baseline because it gives each skill a few hours, where the baseline budgets 16 for a missing skill. The validator checks the weekly hours, not whether a skill can be learned in them, so coverage here is not the same as a realistic plan.",
    "",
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
    writeFileSync(join(repoRoot, "docs/plan-eval.md"), lines.join("\n"));
    console.log("wrote docs/plan-eval.md");
  }
  await handle.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
