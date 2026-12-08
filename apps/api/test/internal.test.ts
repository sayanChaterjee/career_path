import express from "express";
import { pino } from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { clientIp, internalOnly } from "../src/lib/internal";
import { testAuth } from "./helpers/auth";

const { auth, signIn } = testAuth();
const { cookie } = signIn();

const KEY = "k".repeat(40);
const ok = () => Promise.resolve("PONG");

const app = createApp({
  env: { ROLE: "all", WEB_ORIGIN: "http://localhost:3100", INTERNAL_API_KEY: KEY },
  logger: pino({ level: "silent" }),
  probes: { postgres: ok, redisQueue: ok, redisCache: ok },
  auth,
});

describe("internal key", () => {
  it("keeps the liveness probe public and hides everything else without the key", async () => {
    await request(app).get("/health/live").expect(200);
    const res = await request(app).get("/health").expect(404);
    expect(res.body.error.code).toBe("not_found");
    await request(app).get("/health").set("x-internal-key", "wrong").expect(404);
    await request(app).get("/health").set("x-internal-key", KEY).expect(401);
    await request(app).get("/health").set("x-internal-key", KEY).set("Cookie", cookie).expect(200);
  });

  it("trusts the forwarded client IP only with the key", async () => {
    const probe = express();
    probe.use(internalOnly(KEY));
    probe.get("/ip", (req, res) => {
      res.json({ ip: clientIp(req, res) });
    });
    const signed = await request(probe)
      .get("/ip")
      .set("x-internal-key", KEY)
      .set("x-client-ip", "203.0.113.7");
    expect(signed.body.ip).toBe("203.0.113.7");
    const junk = await request(probe)
      .get("/ip")
      .set("x-internal-key", KEY)
      .set("x-client-ip", "not-an-ip");
    expect(junk.body.ip).not.toBe("not-an-ip");
  });

  it("is required in production for the API", () => {
    const base = {
      NODE_ENV: "production",
      DATABASE_URL: "postgres://u:p@h/db",
      REDIS_QUEUE_URL: "redis://h:6379",
      REDIS_CACHE_URL: "redis://h:6379",
    };
    expect(() => loadEnv({ ...base, ROLE: "all" })).toThrow(/INTERNAL_API_KEY/);
    expect(() => loadEnv({ ...base, ROLE: "worker" })).not.toThrow();
    expect(loadEnv({ ...base, ROLE: "api", INTERNAL_API_KEY: KEY }).INTERNAL_API_KEY).toBe(KEY);
  });
});
