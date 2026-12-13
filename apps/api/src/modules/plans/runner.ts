import type { PlanBody, PlanIssue, PlanMode, PlanUsage } from "@careerpath/contracts";
import { costUsd } from "../llm/cost";
import type { ModelPool } from "../llm/pool";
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

  if (mode === "baseline") return baseline(false);
  if (models.length === 0 && options.models.length > 0)
    attempts.push({ model: "all", error: "Every AI model is out of quota for now" });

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
      continue;
    }
    await pool?.succeeded(candidate, result.usage.inputTokens + result.usage.outputTokens);
    usage = add(usage, priced(candidate.model, result.usage));
    if (result.body) {
      await trace.end({ accepted: true, repairs: result.usage.repairs });
      return {
        mode,
        degraded: false,
        body: result.body,
        issues: [],
        usage,
        firstTryValid: result.firstTryValid,
        firstIssues: result.firstIssues,
        attempts,
      };
    }
    const salvaged =
      mode !== "oneshot" && result.draft
        ? autoDefer(result.draft, result.issues, ctx, scope)
        : null;
    if (salvaged) {
      const v = validatePlan(salvaged.draft, ctx, scope);
      usage = { ...usage, autoDeferred: usage.autoDeferred + salvaged.deferred };
      await trace.end({ accepted: true, autoDeferred: salvaged.deferred, issues: result.issues });
      return {
        mode,
        degraded: false,
        body: v.body!,
        issues: result.issues,
        usage,
        firstTryValid: result.firstTryValid,
        firstIssues: result.firstIssues,
        attempts,
      };
    }
    llmIssues = result.issues;
    firstIssues = result.firstIssues;
    break;
  }
  return baseline(true);
}
