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

export function rateLimit({
  redis,
  prefix,
  limit,
  windowSeconds,
  key,
}: RateLimitOptions): RequestHandler {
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
      req.log?.warn({ err: (err as Error).message }, "rate limiter unavailable, allowing request");
      return next();
    }
    const reset = (window + 1) * windowSeconds - now;
    res.setHeader(
      "RateLimit",
      `limit=${limit}, remaining=${Math.max(0, limit - count)}, reset=${reset}`,
    );
    if (count > limit) {
      res.setHeader("Retry-After", String(reset));
      return next(
        new AppError(
          429,
          "rate_limited",
          `You have reached the limit; try again in ${wait(reset)}.`,
        ),
      );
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
