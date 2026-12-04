import { Worker, type Job } from "bullmq";
import type { Redis } from "ioredis";
import type { Logger } from "pino";
import type { Env } from "../config/env";
import { QUEUES, type PingJob, type PingResult } from "./queues";

export interface WorkerDeps {
  env: Pick<Env, "BULLMQ_DRAIN_DELAY_SECONDS" | "BULLMQ_STALLED_INTERVAL_MS">;
  logger: Logger;
  connection: Redis;
}

async function processSystemJob(job: Job<PingJob, PingResult>): Promise<PingResult> {
  if (job.name !== "ping") throw new Error(`unknown system job: ${job.name}`);
  const now = new Date();
  return {
    receivedAt: now.toISOString(),
    latencyMs: now.getTime() - new Date(job.data.sentAt).getTime(),
  };
}

export function startWorkers({ env, logger, connection }: WorkerDeps): Worker[] {
  const log = logger.child({ component: "worker" });

  const system = new Worker<PingJob, PingResult>(QUEUES.system, processSystemJob, {
    connection,
    concurrency: 1,
    drainDelay: env.BULLMQ_DRAIN_DELAY_SECONDS,
    stalledInterval: env.BULLMQ_STALLED_INTERVAL_MS,
  });

  for (const worker of [system]) {
    worker.on("ready", () => log.info({ queue: worker.name }, "worker ready"));
    worker.on("completed", (job) =>
      log.debug({ queue: worker.name, jobId: job.id }, "job completed"),
    );
    worker.on("failed", (job, err) =>
      log.warn(
        { queue: worker.name, jobId: job?.id, attempts: job?.attemptsMade, err },
        "job failed",
      ),
    );
    worker.on("error", (err) => log.error({ queue: worker.name, err }, "worker error"));
  }

  return [system];
}
