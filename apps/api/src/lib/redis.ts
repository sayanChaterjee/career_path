import { Redis } from "ioredis";

/**
 * Connection for BullMQ. BullMQ requires maxRetriesPerRequest: null so that
 * blocking commands are not aborted; it retries on its own.
 */
export function createQueueRedis(url: string): Redis {
  return new Redis(url, { maxRetriesPerRequest: null, enableReadyCheck: true });
}

/**
 * Connection for the cache. Fail fast: a slow cache must never stall a
 * request, the caller falls back to Postgres.
 */
export function createCacheRedis(url: string): Redis {
  return new Redis(url, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2_000,
    commandTimeout: 500,
  });
}
