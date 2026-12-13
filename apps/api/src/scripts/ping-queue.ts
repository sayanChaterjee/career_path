import { Queue, QueueEvents } from "bullmq";
import { loadEnv } from "../config/env";
import { createQueueRedis } from "../lib/redis";
import { PING_JOB, QUEUES, type PingJob, type PingResult } from "../worker/queues";

const env = loadEnv();
const connection = createQueueRedis(env.REDIS_QUEUE_URL);
const queue = new Queue<PingJob, PingResult>(QUEUES.extraction, { connection });
const eventsConnection = createQueueRedis(env.REDIS_QUEUE_URL);
const events = new QueueEvents(QUEUES.extraction, { connection: eventsConnection });

try {
  await events.waitUntilReady();
  const job = await queue.add(
    PING_JOB,
    { sentAt: new Date().toISOString() },
    { removeOnComplete: 100 },
  );
  const result = await job.waitUntilFinished(events, 10_000);
  console.log(`worker answered job ${job.id} in ${result.latencyMs} ms`);
} catch (err) {
  console.error("no answer from the worker. Is it running (ROLE=worker or all)?", err);
  process.exitCode = 1;
} finally {
  await Promise.allSettled([queue.close(), events.close()]);
  connection.disconnect();
  eventsConnection.disconnect();
}
