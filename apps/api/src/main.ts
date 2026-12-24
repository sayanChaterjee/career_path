import type { Server } from "node:http";
import { Queue, QueueEvents, type Worker } from "bullmq";
import { createDb } from "@careerpath/db";
import { embedTexts } from "@careerpath/data/embed";
import { substitutionGroups } from "@careerpath/data/groups";
import { createApp } from "./app";
import { loadEnv } from "./config/env";
import { configurePrices } from "./modules/llm/cost";
import { clientIp } from "./lib/internal";
import { createLogger } from "./lib/logger";
import { createTurnstile } from "./modules/auth/turnstile";
import { createAuthRepository } from "./modules/auth/auth.repository";
import { createGoogleClient } from "./modules/auth/google";
import { allOf, memoryRateLimit, quota, rateLimit } from "./lib/rate-limit";
import { createCacheRedis, createQueueRedis } from "./lib/redis";
import { createCareerRepository } from "./modules/career/career.repository";
import { createCareerService } from "./modules/career/career.service";
import { createModelPool, redisStore, resilientStore, withOwnerBudget } from "./modules/llm/pool";
import { configuredModels, extractionModels } from "./modules/resumes/extraction/llm";
import { createPipelineDeps, dataRawDir } from "./modules/resumes/extraction/runtime";
import { createPlanRepository } from "./modules/plans/plans.repository";
import { createPlanService } from "./modules/plans/plans.service";
import { langfuseTracer, noopTracer } from "./modules/plans/tracer";
import { createProgressHub } from "./modules/resumes/progress-hub";
import { createResumeRepository } from "./modules/resumes/resumes.repository";
import { createResumeService } from "./modules/resumes/resumes.service";
import { startWorkers } from "./worker/index";
import {
  CLEANUP_JOB,
  LEGACY_SYSTEM_QUEUE,
  EXTRACTION_JOB_OPTIONS,
  PLAN_JOB,
  PLAN_JOB_OPTIONS,
  MAX_UPGRADES,
  OVERDUE_UPGRADE_MS,
  QUEUES,
  SWEEP_JOB,
  UPGRADE_JOB_OPTIONS,
  type ExtractionJob,
  type PlanJob,
} from "./worker/queues";

const env = loadEnv();
configurePrices(env.LLM_PRICES);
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

const repo = createResumeRepository(database.db);
const authRepo = createAuthRepository(database.db);
const extractionQueue = new Queue<ExtractionJob | PlanJob>(QUEUES.extraction, {
  connection: queueRedis,
});

const enqueueExtraction = async (resumeId: string) => {
  await extractionQueue.add(
    "extract",
    { resumeId },
    { ...EXTRACTION_JOB_OPTIONS, jobId: resumeId },
  );
};

const groupLabels = new Map(substitutionGroups.map((g) => [g.slug, g.label]));
const career = createCareerService({
  repo: createCareerRepository(database.db),
  cache: cacheRedis,
  groupLabel: (slug) => groupLabels.get(slug) ?? slug,
  embed: (texts) => embedTexts(dataRawDir(env), texts),
});
const planRepo = createPlanRepository(database.db);
const enqueuePlan = async (planId: string) => {
  await extractionQueue.add(PLAN_JOB, { planId }, { ...PLAN_JOB_OPTIONS, jobId: planId });
};
const tracer =
  env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY
    ? langfuseTracer({
        host: env.LANGFUSE_HOST,
        publicKey: env.LANGFUSE_PUBLIC_KEY,
        secretKey: env.LANGFUSE_SECRET_KEY,
        logger,
      })
    : noopTracer;

let server: Server | undefined;
let workers: Worker[] = [];
let queueEvents: QueueEvents | undefined;

if (env.ROLE === "api" || env.ROLE === "all") {
  queueEvents = new QueueEvents(QUEUES.extraction, {
    connection: queueRedis.duplicate(),
    blockingTimeout: env.BULLMQ_DRAIN_DELAY_SECONDS * 1000,
  });
  const service = createResumeService({
    repo,
    retentionDays: env.RESUME_RETENTION_DAYS,
    queue: {
      enqueue: enqueueExtraction,
      cancel: async (resumeId) => {
        const job = await extractionQueue.getJob(resumeId);
        if (job && !(await job.isActive())) await job.remove();
      },
    },
  });

  const signUpsPerIp = quota({
    redis: cacheRedis,
    prefix: "signup-ip",
    limit: env.SIGN_UPS_PER_IP_PER_DAY,
    windowSeconds: 86_400,
  });
  const signUpsTotal = quota({
    redis: cacheRedis,
    prefix: "signup-all",
    limit: env.SIGN_UPS_PER_DAY,
    windowSeconds: 86_400,
  });
  const app = createApp({
    env,
    logger,
    probes: {
      postgres: () => database.pool.query("select 1"),
      redisQueue: () => queueRedis.ping(),
      redisCache: () => cacheRedis.ping(),
    },
    resumes: {
      service,
      repo,
      hub: createProgressHub(queueEvents),
      uploadMaxBytes: env.UPLOAD_MAX_BYTES,
      uploadLimiter: allOf(
        rateLimit({
          redis: cacheRedis,
          prefix: "upload",
          limit: env.UPLOADS_PER_HOUR,
          windowSeconds: 3600,
          key: (req, res) => `${res.locals.ownerHash}:${clientIp(req, res)}`,
        }),
        rateLimit({
          redis: cacheRedis,
          prefix: "upload-day",
          limit: env.UPLOADS_PER_DAY,
          windowSeconds: 86_400,
          key: (_req, res) => String(res.locals.ownerHash),
        }),
      ),
    },
    career,
    auth: {
      repo: authRepo,
      google:
        env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
          ? createGoogleClient({
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
              redirectUri: `${env.WEB_ORIGIN}/api/auth/google/callback`,
            })
          : null,
      allowedEmails: env.AUTH_ALLOWED_EMAILS?.length ? env.AUTH_ALLOWED_EMAILS : null,
      sessionDays: env.SESSION_DAYS,
      limiter: allOf(
        memoryRateLimit({ limit: 600, windowSeconds: 60, key: () => "all" }),
        memoryRateLimit({ limit: 20, windowSeconds: 60, key: (req, res) => clientIp(req, res) }),
        rateLimit({
          redis: cacheRedis,
          prefix: "signin",
          limit: env.SIGN_INS_PER_HOUR,
          windowSeconds: 3600,
          key: (req, res) => clientIp(req, res),
        }),
      ),
      clientIp,
      ...(env.TURNSTILE_SECRET_KEY
        ? { isHuman: createTurnstile({ secret: env.TURNSTILE_SECRET_KEY, logger }) }
        : {}),
      allowSignUp: async (ip) => {
        const perIp = await signUpsPerIp(ip);
        return perIp && (await signUpsTotal("all"));
      },
    },
    plans: {
      service: createPlanService({
        plans: planRepo,
        resumes: repo,
        career,
        enqueue: enqueuePlan,
        defaultMode: env.PLAN_MODE,
      }),
      repo: planRepo,
      hub: createProgressHub(queueEvents),
      limiter: allOf(
        rateLimit({
          redis: cacheRedis,
          prefix: "plan",
          limit: env.PLANS_PER_HOUR,
          windowSeconds: 3600,
          key: (req, res) => `${res.locals.ownerHash}:${clientIp(req, res)}`,
        }),
        rateLimit({
          redis: cacheRedis,
          prefix: "plan-day",
          limit: env.PLANS_PER_DAY,
          windowSeconds: 86_400,
          key: (_req, res) => String(res.locals.ownerHash),
        }),
      ),
    },
  });
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
    logger.warn("Google sign-in is not configured; every data route will answer 401");
  server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, "api listening"));
}

if (env.ROLE === "worker" || env.ROLE === "all") {
  const store = resilientStore(redisStore(cacheRedis));
  const pool = createModelPool({
    store,
    dailyTokens: (m) => (m.provider === "groq" ? env.GROQ_DAILY_TOKENS : 0),
    onEvent: (e) =>
      logger.warn({ ...e, until: new Date(e.untilMs).toISOString() }, "llm model paused"),
    onDrain: (e) => logger.warn(e, "llm daily budget draining"),
  });
  const poolFor = (ownerHash: string) =>
    withOwnerBudget(pool, ownerHash, {
      dailyTokens: env.USER_DAILY_TOKENS,
      store,
      onExhausted: (owner, spent) =>
        logger.warn({ owner, spent }, "user reached their daily AI share"),
    });
  const llm = configuredModels(env);
  const extractors = extractionModels(llm, env);
  const pipeline = {
    ...createPipelineDeps(env, database.db, cacheRedis, { models: llm, pool }),
    llm: extractors,
    pool,
  };
  const names = (list: typeof llm) => list.map((m) => `${m.provider}/${m.model}`);
  logger.info(
    { mode: env.EXTRACTION_MODE, extraction: names(extractors), plans: names(llm) },
    llm.length ? "llm ready" : "no LLM configured, keyword extraction only",
  );
  const upgraderFor = (
    add: (id: string, round: number) => ExtractionJob | PlanJob,
    name: string,
    models: typeof llm,
  ) => ({
    delay: () => pool.nextAvailableIn(models),
    schedule: async (id: string, round: number, delayMs: number) => {
      await extractionQueue.add(name, add(id, round), {
        ...UPGRADE_JOB_OPTIONS,
        delay: delayMs,
        jobId: `${id}-upgrade-${round}`,
      });
    },
  });
  const retryUpgrades = async () => {
    const before = new Date(Date.now() - OVERDUE_UPGRADE_MS);
    const late = { ...UPGRADE_JOB_OPTIONS, removeOnComplete: true, removeOnFail: true };
    const resumeIds = await repo.overdueUpgrades(before);
    const planIds = await planRepo.overdueUpgrades(before);
    await Promise.all([
      ...resumeIds.map((resumeId) =>
        extractionQueue.add(
          "extract",
          { resumeId, upgrade: MAX_UPGRADES },
          { ...late, jobId: `${resumeId}-upgrade-late` },
        ),
      ),
      ...planIds.map((planId) =>
        extractionQueue.add(
          PLAN_JOB,
          { planId, upgrade: MAX_UPGRADES },
          { ...late, jobId: `${planId}-upgrade-late` },
        ),
      ),
    ]);
    return resumeIds.length + planIds.length;
  };
  workers = startWorkers({
    sweepSessions: () => authRepo.deleteExpiredSessions(),
    retryUpgrades,
    env,
    logger,
    connection: queueRedis,
    repo,
    pipeline,
    upgrader: upgraderFor((resumeId, upgrade) => ({ resumeId, upgrade }), "extract", extractors),
    onUpgraded: (resumeId) => career.forgetResume(resumeId),
    requeue: enqueueExtraction,
    poolFor,
    plan: {
      plans: planRepo,
      career,
      models: llm,
      pool,
      poolFor,
      upgrader: upgraderFor((planId, upgrade) => ({ planId, upgrade }), PLAN_JOB, llm),
      tracer,
      llmTimeoutMs: env.LLM_TIMEOUT_MS,
    },
  });
  const legacy = new Queue(LEGACY_SYSTEM_QUEUE, { connection: queueRedis });
  void Promise.all([legacy.removeJobScheduler(CLEANUP_JOB), legacy.removeJobScheduler(SWEEP_JOB)])
    .catch((err: unknown) => logger.warn({ err }, "could not remove old maintenance schedules"))
    .finally(() => legacy.close());
}

const warmStart = Date.now();
void embedTexts(dataRawDir(env), ["warm up"])
  .then(() => logger.info({ ms: Date.now() - warmStart }, "embedding model loaded"))
  .catch((err: unknown) => logger.warn({ err }, "could not preload the embedding model"));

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
    await Promise.allSettled([queueEvents?.close(), extractionQueue.close()]);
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
