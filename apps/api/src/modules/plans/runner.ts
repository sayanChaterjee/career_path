import type { PlanBody, PlanIssue, PlanMode, PlanUsage } from "@careerpath/contracts";
import { costUsd } from "../llm/cost";
import { cooldownFor, type ModelPool } from "../llm/pool";
import type { LlmCandidate } from "../resumes/extraction/llm";
import { baselinePlan } from "./baseline";
import { buildScope, type PlanContext } from "./context";
import { emptyUsage, runAgent, runOneShot, type PlannerResult } from "./llm-planner";
import type { Tracer } from "./tracer";
import { autoDefer, validatePlan } from "./validate";

export type PlanOutcome = {
  mode: PlanMode;
  degraded: boolean;
  body: PlanBody;
  issues: PlanIssue[];
  usage: PlanUsage;
  firstTryValid: boolean;
  firstIssues: PlanIssue[];
  attempts: { model: string; error: string }[];
  rescuedBy?: "draft";
};

export type RunOptions = {
  mode: PlanMode;
  models: LlmCandidate[];
  pool?: ModelPool;
  tracer: Tracer;
  timeoutMs?: number;
  onStep?: (step: string) => void;
};

const zero: PlanUsage = {
  llmCalls: 0,
  toolCalls: 0,
  repairs: 0,
  inputTokens: 0,
  outputTokens: 0,
  autoDeferred: 0,
  costUsd: 0,
};

const add = (a: PlanUsage, b: PlanUsage): PlanUsage => ({
  llmCalls: a.llmCalls + b.llmCalls,
  toolCalls: a.toolCalls + b.toolCalls,
  repairs: a.repairs + b.repairs,
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  autoDeferred: a.autoDeferred + b.autoDeferred,
  costUsd: a.costUsd + b.costUsd,
});

const priced = (model: string, u: PlanUsage): PlanUsage => ({
  ...u,
  costUsd: costUsd(model, u.inputTokens, u.outputTokens),
});

export async function runPlanner(ctx: PlanContext, options: RunOptions): Promise<PlanOutcome> {
  const { mode, tracer, timeoutMs, onStep, pool } = options;
  const models = pool ? await pool.available(options.models) : options.models;
  const trace = tracer.trace(`plan:${mode}`, {
    from: ctx.from.slug,
    target: ctx.target.slug,
    weeks: ctx.input.weeks,
    hoursPerWeek: ctx.input.hoursPerWeek,
  });
  const scope = await buildScope(ctx);
  const attempts: PlanOutcome["attempts"] = [];
  let usage = zero;
  let llmIssues: PlanIssue[] = [];
  let firstIssues: PlanIssue[] = [];

  const baseline = async (degraded: boolean): Promise<PlanOutcome> => {
    onStep?.("building the plan");
    const v = validatePlan(await baselinePlan(ctx, scope), ctx, scope);
    if (!v.body) throw new Error(`baseline plan failed validation: ${JSON.stringify(v.issues)}`);
    const outcome: PlanOutcome = {
      mode,
      degraded,
      body: v.body,
      issues: llmIssues,
      usage,
      firstTryValid: !degraded,
      firstIssues,
      attempts,
    };
    await trace.end({ degraded, issues: llmIssues, weeks: v.body.weeks.length });
    return outcome;
  };

  const accept = async (
    result: PlannerResult,
    first: Pick<PlanOutcome, "firstTryValid" | "firstIssues">,
    rescuedBy?: "draft",
  ): Promise<PlanOutcome | null> => {
    const extra = rescuedBy ? { rescuedBy } : {};
    if (result.body) {
      await trace.end({ accepted: true, repairs: result.usage.repairs, ...extra });
      return {
        mode,
        degraded: false,
        body: result.body,
        issues: [],
        usage,
        ...first,
        attempts,
        ...extra,
      };
    }
    const salvaged =
      mode !== "oneshot" && result.draft
        ? autoDefer(result.draft, result.issues, ctx, scope)
        : null;
    if (!salvaged) return null;
    const v = validatePlan(salvaged.draft, ctx, scope);
    usage = { ...usage, autoDeferred: usage.autoDeferred + salvaged.deferred };
    await trace.end({
      accepted: true,
      autoDeferred: salvaged.deferred,
      issues: result.issues,
      ...extra,
    });
    return {
      mode,
      degraded: false,
      body: v.body!,
      issues: result.issues,
      usage,
      ...first,
      attempts,
      ...extra,
    };
  };

  const tryDraft = async (
    candidate: LlmCandidate,
    first: Pick<PlanOutcome, "firstTryValid" | "firstIssues">,
  ): Promise<PlanOutcome | null> => {
    onStep?.("trying a simpler plan");
    const spentDraft = emptyUsage();
    try {
      const draft = await runOneShot(ctx, scope, candidate, trace, {
        timeoutMs,
        onStep,
        usage: spentDraft,
        maxRepairs: 2,
      });
      await pool?.succeeded(candidate, draft.usage.inputTokens + draft.usage.outputTokens);
      usage = add(usage, priced(candidate.model, draft.usage));
      return await accept(draft, first, "draft");
    } catch (err) {
      await pool?.failed(candidate, err, spentDraft.inputTokens + spentDraft.outputTokens);
      usage = add(usage, priced(candidate.model, spentDraft));
      attempts.push({
        model: candidate.model,
        error: `draft: ${(err as Error).message}`.slice(0, 300),
      });
      return null;
    }
  };

  if (mode === "baseline") return baseline(false);
  if (models.length === 0 && options.models.length > 0)
    attempts.push({ model: "all", error: "Every AI model is out of quota for now" });
  else
    for (const skipped of options.models.filter((m) => !models.includes(m)))
      attempts.push({
        model: skipped.model,
        error: "skipped: cooling down or out of daily budget",
      });

  for (const candidate of models) {
    let result: PlannerResult;
    const spent = emptyUsage();
    try {
      result =
        mode === "agent"
          ? await runAgent(ctx, scope, candidate, trace, { timeoutMs, onStep, usage: spent })
          : await runOneShot(ctx, scope, candidate, trace, {
              timeoutMs,
              onStep,
              usage: spent,
              maxRepairs: mode === "draft" ? 2 : 0,
            });
    } catch (err) {
      await pool?.failed(candidate, err, spent.inputTokens + spent.outputTokens);
      usage = add(usage, priced(candidate.model, spent));
      attempts.push({ model: candidate.model, error: (err as Error).message.slice(0, 300) });
      if (mode === "agent" && cooldownFor(err) === 0) {
        const issue = { code: "agent_failed", message: (err as Error).message.slice(0, 300) };
        const rescued = await tryDraft(candidate, { firstTryValid: false, firstIssues: [issue] });
        if (rescued) return rescued;
      }
      continue;
    }
    await pool?.succeeded(candidate, result.usage.inputTokens + result.usage.outputTokens);
    usage = add(usage, priced(candidate.model, result.usage));
    const first = { firstTryValid: result.firstTryValid, firstIssues: result.firstIssues };
    const done = await accept(result, first);
    if (done) return done;

    if (mode === "agent") {
      const rescued = await tryDraft(candidate, first);
      if (rescued) return rescued;
    }
    llmIssues = result.issues;
    firstIssues = result.firstIssues;
    break;
  }
  return baseline(true);
}
