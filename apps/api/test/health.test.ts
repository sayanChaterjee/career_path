import { pino } from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { HealthResponse } from "@careerpath/contracts";
import { createApp } from "../src/app";
import type { HealthProbes } from "../src/modules/health/health.service";
import { testAuth } from "./helpers/auth";

const { auth, signIn } = testAuth();
const { cookie } = signIn();

const ok = () => Promise.resolve("PONG");
const fail = () => Promise.reject(new Error("connection refused"));
const hang = () => new Promise(() => {});

function appWith(probes: Partial<HealthProbes> = {}) {
  return createApp({
    env: { ROLE: "all", WEB_ORIGIN: "http://localhost:3100" },
    logger: pino({ level: "silent" }),
    probes: { postgres: ok, redisQueue: ok, redisCache: ok, ...probes },
    auth,
  });
}

describe("GET /health", () => {
  it("returns 200 and a valid body when every dependency is up", async () => {
    const res = await request(appWith()).get("/health").set("Cookie", cookie);
    expect(res.status).toBe(200);
    const body = HealthResponse.parse(res.body);
    expect(body.status).toBe("ok");
    expect(body.services.data).toBe("up");
    expect(res.body).not.toHaveProperty("role");
    expect(res.body).not.toHaveProperty("uptimeSeconds");
  });

  it("returns 503 and names the failing service without internal detail", async () => {
    const res = await request(appWith({ redisCache: fail }))
      .get("/health")
      .set("Cookie", cookie);
    expect(res.status).toBe(503);
    const body = HealthResponse.parse(res.body);
    expect(body.status).toBe("degraded");
    expect(body.services).toEqual({ data: "up", processing: "up", limits: "down" });
    expect(JSON.stringify(res.body)).not.toMatch(/refused|redis|postgres/i);
  });

  it("times out a dependency that never answers", async () => {
    const res = await request(appWith({ postgres: hang }))
      .get("/health")
      .set("Cookie", cookie);
    expect(res.status).toBe(503);
    expect(res.body.services.data).toBe("down");
  }, 5_000);
});

describe("GET /health without a session", () => {
  it("answers 401 and does not run the probes", async () => {
    let probed = false;
    const res = await request(
      appWith({
        postgres: () => {
          probed = true;
          return ok();
        },
      }),
    ).get("/health");
    expect(res.status).toBe(401);
    expect(probed).toBe(false);
  });
});

describe("GET /health/live", () => {
  it("does not touch dependencies", async () => {
    const res = await request(appWith({ postgres: fail, redisQueue: fail, redisCache: fail })).get(
      "/health/live",
    );
    expect(res.status).toBe(200);
  });
});

describe("errors", () => {
  it("returns the shared error shape for unknown routes, with a request id", async () => {
    const res = await request(appWith()).get("/nope").set("x-request-id", "test-123");
    expect(res.status).toBe(404);
    expect(res.headers["x-request-id"]).toBe("test-123");
    expect(res.body).toEqual({
      error: { code: "not_found", message: "No route for GET /nope", requestId: "test-123" },
    });
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await request(appWith())
      .post("/health")
      .set("content-type", "application/json")
      .send("{not json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("invalid_json");
  });
});

describe("GET /health/ready", () => {
  it("answers without a session with a yes or no and nothing else", async () => {
    const up = await request(appWith()).get("/health/ready");
    expect(up.status).toBe(200);
    expect(up.body).toEqual({ ready: true });
    const down = await request(appWith({ redisQueue: fail })).get("/health/ready");
    expect(down.status).toBe(200);
    expect(down.body).toEqual({ ready: false });
  });

  it("shares one check between requests for a few seconds", async () => {
    let probes = 0;
    const app = appWith({
      postgres: () => {
        probes++;
        return ok();
      },
    });
    await Promise.all([1, 2, 3, 4, 5].map(() => request(app).get("/health/ready")));
    await request(app).get("/health/ready");
    expect(probes).toBe(1);
  });
});
