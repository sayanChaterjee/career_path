import type { Request, RequestHandler, Response } from "express";
import type { Redis } from "ioredis";
import { AppError } from "./errors";

export type RateLimitOptions = {
  redis: Redis;
  prefix: string;
  limit: number;
  windowSeconds: number;
  key: (req: Request, res: Response) => string;
};

export function wait(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 90) return `${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} hours`;
}

export function memoryCounter(maxKeys = 50_000) {
  const counts = new Map<string, { count: number; until: number }>();
  return (key: string, windowSeconds: number, nowMs = Date.now()): number => {
    if (counts.size >= maxKeys) {
      for (const [k, v] of counts) if (v.until <= nowMs) counts.delete(k);
      if (counts.size >= maxKeys) counts.clear();
    }
    const entry = counts.get(key);
    if (!entry || entry.until <= nowMs) {
      counts.set(key, { count: 1, until: nowMs + windowSeconds * 1000 });
      return 1;
    }
    entry.count += 1;
    return entry.count;
  };
}

function refuse(reset: number) {
  return new AppError(
    429,
    "rate_limited",
    `You have reached the limit; try again in ${wait(reset)}.`,
  );
}

export function memoryRateLimit({
  limit,
  windowSeconds,
  key,
}: Omit<RateLimitOptions, "redis" | "prefix">): RequestHandler {
  const count = memoryCounter();
  return (req, res, next) => {
    const now = Math.floor(Date.now() / 1000);
    const window = Math.floor(now / windowSeconds);
    const reset = (window + 1) * windowSeconds - now;
    if (count(`${key(req, res)}:${window}`, reset) > limit) {
      res.setHeader("Retry-After", String(reset));
      return next(refuse(reset));
    }
    next();
  };
}

export function rateLimit({
  redis,
  prefix,
  limit,
  windowSeconds,
  key,
}: RateLimitOptions): RequestHandler {
  const fallback = memoryCounter();
  return async (req, res, next) => {
    const now = Math.floor(Date.now() / 1000);
    const window = Math.floor(now / windowSeconds);
    const redisKey = `rl:${prefix}:${key(req, res)}:${window}`;
    let count: number;
    try {
      const result = await redis
        .multi()
        .incr(redisKey)
        .expire(redisKey, windowSeconds, "NX")
        .exec();
      count = Number(result?.[0]?.[1] ?? 0);
    } catch (err) {
      req.log?.warn(
        { err: (err as Error).message },
        "rate limiter unavailable, counting in memory",
      );
      count = fallback(redisKey, (window + 1) * windowSeconds - now);
    }
    const reset = (window + 1) * windowSeconds - now;
    res.setHeader(
      "RateLimit",
      `limit=${limit}, remaining=${Math.max(0, limit - count)}, reset=${reset}`,
    );
    if (count > limit) {
      res.setHeader("Retry-After", String(reset));
      return next(refuse(reset));
    }
    next();
  };
}

export function allOf(...limiters: RequestHandler[]): RequestHandler {
  return (req, res, next) => {
    const run = (i: number): void => {
      if (i >= limiters.length) return next();
      void limiters[i]!(req, res, (err?: unknown) => (err ? next(err) : run(i + 1)));
    };
    run(0);
  };
}

export type Quota = (key: string) => Promise<boolean>;

export function quota({
  redis,
  prefix,
  limit,
  windowSeconds,
}: Omit<RateLimitOptions, "key">): Quota {
  const fallback = memoryCounter();
  return async (key) => {
    const now = Math.floor(Date.now() / 1000);
    const window = Math.floor(now / windowSeconds);
    const redisKey = `rl:${prefix}:${key}:${window}`;
    const ttl = (window + 1) * windowSeconds - now;
    let count: number;
    try {
      const result = await redis
        .multi()
        .incr(redisKey)
        .expire(redisKey, windowSeconds, "NX")
        .exec();
      count = Number(result?.[0]?.[1] ?? 0);
    } catch {
      count = fallback(redisKey, ttl);
    }
    return count <= limit;
  };
}
