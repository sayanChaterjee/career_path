import type { Server } from "node:http";
import type { Worker } from "bullmq";
import { createDb } from "@careerpath/db";
import { createApp } from "./app";
import { loadEnv } from "./config/env";
import { createLogger } from "./lib/logger";
import { createCacheRedis, createQueueRedis } from "./lib/redis";
import { startWorkers } from "./worker/index";

const env = loadEnv();
const logger = createLogger(env);

const database = createDb(env.DATABASE_URL);
const queueRedis = createQueueRedis(env.REDIS_QUEUE_URL);
const cacheRedis = createCacheRedis(env.REDIS_CACHE_URL);

for (const [name, client] of [
  ["redisQueue", queueRedis],
  ["redisCache", cacheRedis],
] as const) {
  client.on("error", (err) =>
    logger.warn({ redis: name, err: err.message }, "redis connection error"),
  );
}

let server: Server | undefined;
let workers: Worker[] = [];

if (env.ROLE === "api" || env.ROLE === "all") {
  const app = createApp({
    env,
    logger,
    probes: {
      postgres: () => database.pool.query("select 1"),
      redisQueue: () => queueRedis.ping(),
      redisCache: () => cacheRedis.ping(),
    },
  });
  server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, "api listening"));
}

if (env.ROLE === "worker" || env.ROLE === "all") {
  workers = startWorkers({ env, logger, connection: queueRedis });
}

// Graceful shutdown: stop taking new work, let in-flight work finish, then close
// connections. A hard timeout makes sure the process exits anyway.
let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutting down");

  const force = setTimeout(() => {
    logger.error("shutdown timed out, forcing exit");
    process.exit(1);
  }, env.SHUTDOWN_TIMEOUT_MS);
  force.unref();

  try {
    await Promise.all([
      server ? new Promise<void>((resolve) => server!.close(() => resolve())) : undefined,
      ...workers.map((w) => w.close()),
    ]);
    await Promise.allSettled([queueRedis.quit(), cacheRedis.quit(), database.close()]);
    logger.info("shutdown complete");
    process.exit(0);
  } catch (err) {
    logger.error({ err }, "error during shutdown");
    process.exit(1);
  }
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => logger.error({ err: reason }, "unhandled rejection"));
