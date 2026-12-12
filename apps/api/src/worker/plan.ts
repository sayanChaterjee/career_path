import { UnrecoverableError, type Job } from "bullmq";
import type { Logger } from "pino";
import type { PlanBody } from "@careerpath/contracts";
import { AppError } from "../lib/errors";
import type { CareerService } from "../modules/career/career.service";
import { buildContext } from "../modules/plans/context";
import type { PlanRepository } from "../modules/plans/plans.repository";
import { runPlanner } from "../modules/plans/runner";
import type { Tracer } from "../modules/plans/tracer";
import type { ModelPool } from "../modules/llm/pool";
import type { LlmCandidate } from "../modules/resumes/extraction/llm";
import type { PlanJob } from "./queues";
import { scheduleUpgrade, type Upgrader } from "./upgrade";

export type PlanProcessorDeps = {
  plans: PlanRepository;
  career: CareerService;
  models: LlmCandidate[];
  pool?: ModelPool;
  poolFor?: (ownerHash: string) => ModelPool;
  upgrader?: Upgrader;
  tracer: Tracer;
  logger: Logger;
  llmTimeoutMs: number;
};

type PlanRow = NonNullable<Awaited<ReturnType<PlanRepository["loadForJob"]>>>;

export function createPlanProcessor(deps: PlanProcessorDeps) {
  const { plans, career, models, upgrader, tracer, logger, llmTimeoutMs } = deps;
  const poolOf = (ownerHash: string) => deps.poolFor?.(ownerHash) ?? deps.pool;

  const later = (planId: string, round: number) =>
    scheduleUpgrade(models.length > 0 ? upgrader : undefined, planId, round, (at) =>
      plans.setUpgradeAt(planId, at),
    );

  async function plan(row: PlanRow, onStep?: (s: string) => void) {
    const pool = poolOf(row.ownerHash);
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
      ...(pool ? { pool } : {}),
      tracer,
      timeoutMs: llmTimeoutMs,
      ...(onStep ? { onStep } : {}),
    });
    return { outcome, seniority: profile.seniority ?? null };
  }

  const record = (planId: string, r: Awaited<ReturnType<typeof plan>>) =>
    plans.complete(planId, {
      seniority: r.seniority,
      plan: r.outcome.body,
      issues: r.outcome.issues,
      usage: r.outcome.usage,
      degraded: r.outcome.degraded,
      trace: { attempts: r.outcome.attempts, firstTryValid: r.outcome.firstTryValid },
    });

  const unavailable = (r: Awaited<ReturnType<typeof plan>>) =>
    r.outcome.degraded && r.outcome.mode !== "baseline" && r.outcome.attempts.length > 0;

  async function upgrade(planId: string, round: number, log: Logger) {
    const row = await plans.loadForJob(planId);
    if (!row) return { status: "skipped" };
    if (
      row.status !== "succeeded" ||
      !row.degraded ||
      row.mode === "baseline" ||
      (await plans.hasRevisions(planId))
    ) {
      await plans.setUpgradeAt(planId, null);
      return { status: "skipped" };
    }
    try {
      const r = await plan(row);
      if (r.outcome.degraded) throw new Error(r.outcome.attempts.map((a) => a.error).join("; "));
      await record(planId, r);
      log.info({ round, usage: r.outcome.usage }, "plan upgraded");
      return { status: "succeeded" };
    } catch (err) {
      const at = await later(planId, round + 1);
      log.warn({ round, err: (err as Error).message, next: at }, "plan upgrade postponed");
      return { status: "skipped" };
    }
  }

  return async function process(job: Job<PlanJob>) {
    const { planId } = job.data;
    const log = logger.child({ planId, jobId: job.id, attempt: job.attemptsMade + 1 });
    if (job.data.upgrade) return upgrade(planId, job.data.upgrade, log);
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
      const r = await plan(row, (s) => void step(s));
      await pending;
      await record(planId, r);
      if (unavailable(r)) {
        const at = await later(planId, 1);
        if (at) log.info({ at }, "plan upgrade scheduled");
      }
      const { outcome } = r;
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
