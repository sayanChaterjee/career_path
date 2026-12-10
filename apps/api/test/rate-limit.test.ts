import express from "express";
import type { Redis } from "ioredis";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "../src/lib/errors";
import { allOf, rateLimit } from "../src/lib/rate-limit";

function fakeRedis(fail = false): Redis {
  const counts = new Map<string, number>();
  return {
    multi() {
      let key = "";
      const chain = {
        incr(k: string) {
          key = k;
          return chain;
        },
        expire() {
          return chain;
        },
        async exec() {
          if (fail) throw new Error("down");
          counts.set(key, (counts.get(key) ?? 0) + 1);
          return [[null, counts.get(key)]];
        },
      };
      return chain;
    },
  } as unknown as Redis;
}

function appWith(redis: Redis) {
  const app = express();
  app.post(
    "/",
    rateLimit({ redis, prefix: "t", limit: 2, windowSeconds: 60, key: () => "k" }),
    (_req, res) => {
      res.json({ ok: true });
    },
  );
  app.use(errorHandler);
  return app;
}

describe("rateLimit", () => {
  it("allows up to the limit, then answers 429 with Retry-After", async () => {
    const app = appWith(fakeRedis());
    expect((await request(app).post("/")).status).toBe(200);
    expect((await request(app).post("/")).status).toBe(200);
    const third = await request(app).post("/");
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe("rate_limited");
    expect(Number(third.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("fails open when Redis is unavailable", async () => {
    expect((await request(appWith(fakeRedis(true))).post("/")).status).toBe(200);
  });

  it("allOf enforces the tighter of an hourly and a daily cap", async () => {
    const redis = fakeRedis();
    const app = express();
    app.post(
      "/",
      allOf(
        rateLimit({ redis, prefix: "hour", limit: 5, windowSeconds: 3600, key: () => "k" }),
        rateLimit({ redis, prefix: "day", limit: 3, windowSeconds: 86_400, key: () => "k" }),
      ),
      (_req, res) => {
        res.json({ ok: true });
      },
    );
    app.use(errorHandler);
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await request(app).post("/")).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
  });
});
