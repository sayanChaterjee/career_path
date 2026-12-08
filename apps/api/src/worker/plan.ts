import { UnrecoverableError, type Job } from "bullmq";
import type { Logger } from "pino";
import type { PlanBody } from "@careerpath/contracts";
import { AppError } from "../lib/errors";
import type { CareerService } from "../modules/career/career.service";
import { buildContext } from "../modules/plans/context";
import type { PlanRepository } from "../modules/plans/plans.repository";
import { runPlanner } from "../modules/plans/runner";
import type { Tracer } from "../modules/plans/tracer";
import type { LlmCandidate } from "../modules/resumes/extraction/llm";
import type { PlanJob } from "./queues";

export type PlanProcessorDeps = {
  plans: PlanRepository;
  career: CareerService;
  models: LlmCandidate[];
  tracer: Tracer;
  logger: Logger;
  llmTimeoutMs: number;
};

export function createPlanProcessor(deps: PlanProcessorDeps) {
  const { plans, career, models, tracer, logger, llmTimeoutMs } = deps;
  return async function process(job: Job<PlanJob>) {
    const { planId } = job.data;
    const log = logger.child({ planId, jobId: job.id, attempt: job.attemptsMade + 1 });
    const row = await plans.loadForJob(planId);
    if (!row || row.status === "succeeded" || row.status === "failed") return { status: "skipped" };
    let pending: Promise<unknown> = Promise.resolve();
    const step = (s: string) => {
      pending = pending
        .then(() => plans.setStep(planId, s))
        .then(() => job.updateProgress({ step: s }))
        .catch(() => undefined);
      return pending;
    };
    try {
      await step("starting");
      const profile = await career.profileForResume(row.resumeId);
      const parent = row.parentId ? await plans.loadForJob(row.parentId) : undefined;
      const ctx = await buildContext(career, profile, {
        from: row.fromRole ?? undefined,
        target: row.targetRole,
        weeks: row.weeks,
        hoursPerWeek: row.hoursPerWeek,
        ...(parent?.plan && row.message
          ? { revision: { message: row.message, previous: parent.plan as PlanBody } }
          : {}),
      });
      const outcome = await runPlanner(ctx, {
        mode: row.mode,
        models,
        tracer,
        timeoutMs: llmTimeoutMs,
        onStep: (s) => void step(s),
      });
      await pending;
      await plans.complete(planId, {
        seniority: profile.seniority ?? null,
        plan: outcome.body,
        issues: outcome.issues,
        usage: outcome.usage,
        degraded: outcome.degraded,
        trace: { attempts: outcome.attempts, firstTryValid: outcome.firstTryValid },
      });
      log.info(
        { mode: outcome.mode, degraded: outcome.degraded, usage: outcome.usage },
        "plan ready",
      );
      return { status: "succeeded" };
    } catch (err) {
      const last = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      await pending;
      if (err instanceof AppError || last) {
        const code = err instanceof AppError ? err.code : "plan_failed";
        await plans.fail(planId, code, (err as Error).message);
        log.warn({ err: (err as Error).message }, "plan failed");
        throw new UnrecoverableError((err as Error).message);
      }
      throw err;
    }
  };
}
