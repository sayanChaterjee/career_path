import { Worker, type Job } from "bullmq";
import type { Redis } from "ioredis";
import type { Logger } from "pino";
import type { Env } from "../config/env";
import type { ResumeRepository } from "../modules/resumes/resumes.repository";
import { createExtractionProcessor, type ExtractionProcessorDeps } from "./extraction";
import { createPlanProcessor, type PlanProcessorDeps } from "./plan";
import {
  CLEANUP_EVERY_MS,
  PING_JOB,
  QUEUES,
  STUCK_AFTER_MS,
  SWEEP_EVERY_MS,
  PLAN_JOB,
  type ExtractionJob,
  type PingJob,
  type PlanJob,
  type PingResult,
} from "./queues";

export interface WorkerDeps {
  env: Pick<
    Env,
    | "BULLMQ_DRAIN_DELAY_SECONDS"
    | "BULLMQ_STALLED_INTERVAL_MS"
    | "EXTRACTION_CONCURRENCY"
    | "EXTRACTION_RATE_PER_MINUTE"
  >;
  logger: Logger;
  connection: Redis;
  repo: ResumeRepository;
  pipeline: ExtractionProcessorDeps["pipeline"];
  upgrader?: ExtractionProcessorDeps["upgrader"];
  onUpgraded?: ExtractionProcessorDeps["onUpgraded"];
  poolFor?: ExtractionProcessorDeps["poolFor"];
  requeue: (resumeId: string) => Promise<void>;
  plan?: Omit<PlanProcessorDeps, "logger">;
  sweepSessions?: () => Promise<number>;
  retryUpgrades?: () => Promise<number>;
}

export interface Maintenance {
  cleanup: () => Promise<{ deleted: number; sessions: number }>;
  sweep: () => Promise<{ requeued: number; upgrades: number }>;
}

export function maintenanceTasks(
  repo: ResumeRepository,
  requeue: (resumeId: string) => Promise<void>,
  log: Logger,
  sweepSessions: () => Promise<number> = async () => 0,
  retryUpgrades: () => Promise<number> = async () => 0,
): Maintenance {
  return {
    async cleanup() {
      const deleted = await repo.deleteExpired();
      if (deleted > 0) log.info({ deleted }, "expired resumes deleted");
      const sessions = await sweepSessions();
      if (sessions > 0) log.info({ sessions }, "expired sessions deleted");
      return { deleted, sessions };
    },
    async sweep() {
      const stuck = await repo.findStuck(STUCK_AFTER_MS);
      for (const id of stuck) {
        await repo.touch(id);
        await requeue(id);
      }
      if (stuck.length > 0) log.warn({ requeued: stuck.length }, "requeued stuck resumes");
      const upgrades = await retryUpgrades();
      if (upgrades > 0) log.warn({ upgrades }, "re-queued overdue upgrades");
      return { requeued: stuck.length, upgrades };
    },
  };
}

export function startMaintenance(tasks: Maintenance, log: Logger): () => void {
  const run = (name: keyof Maintenance) => () =>
    void tasks[name]().catch((err: unknown) => log.warn({ err, task: name }, "maintenance failed"));
  const timers = [
    setTimeout(run("sweep"), 30_000),
    setTimeout(run("cleanup"), 60_000),
    setInterval(run("sweep"), SWEEP_EVERY_MS),
    setInterval(run("cleanup"), CLEANUP_EVERY_MS),
  ];
  for (const t of timers) t.unref();
  return () => timers.forEach((t) => clearTimeout(t));
}

export function startWorkers({
  env,
  logger,
  connection,
  repo,
  pipeline,
  upgrader,
  onUpgraded,
  poolFor,
  requeue,
  plan,
  sweepSessions,
  retryUpgrades,
}: WorkerDeps): Worker[] {
  const log = logger.child({ component: "worker" });
  startMaintenance(maintenanceTasks(repo, requeue, log, sweepSessions, retryUpgrades), log);
  const common = {
    connection,
    drainDelay: env.BULLMQ_DRAIN_DELAY_SECONDS,
    stalledInterval: env.BULLMQ_STALLED_INTERVAL_MS,
  };

  const extract = createExtractionProcessor({
    repo,
    pipeline,
    logger: log,
    ...(upgrader ? { upgrader } : {}),
    ...(onUpgraded ? { onUpgraded } : {}),
    ...(poolFor ? { poolFor } : {}),
  });
  const planner = plan ? createPlanProcessor({ ...plan, logger: log }) : undefined;
  const extraction = new Worker<ExtractionJob | PlanJob | PingJob>(
    QUEUES.extraction,
    async (job) => {
      if (job.name === PING_JOB) {
        const now = new Date();
        return {
          receivedAt: now.toISOString(),
          latencyMs: now.getTime() - new Date((job.data as PingJob).sentAt).getTime(),
        } satisfies PingResult;
      }
      if (job.name === PLAN_JOB) {
        if (!planner) throw new Error("plan jobs are not enabled on this worker");
        return planner(job as Job<PlanJob>);
      }
      return extract(job as Job<ExtractionJob>);
    },
    {
      ...common,
      concurrency: env.EXTRACTION_CONCURRENCY,
      limiter: { max: env.EXTRACTION_RATE_PER_MINUTE, duration: 60_000 },
    },
  );

  const workers: Worker[] = [extraction];
  for (const worker of workers) {
    worker.on("ready", () => log.info({ queue: worker.name }, "worker ready"));
    worker.on("completed", (job) =>
      log.debug({ queue: worker.name, jobId: job.id }, "job completed"),
    );
    worker.on("failed", (job, err) =>
      log.warn(
        { queue: worker.name, jobId: job?.id, attempts: job?.attemptsMade, err: err.message },
        "job failed",
      ),
    );
    worker.on("error", (err) => log.error({ queue: worker.name, err }, "worker error"));
  }

  return workers;
}
