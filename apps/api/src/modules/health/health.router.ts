import { Router, type RequestHandler } from "express";
import type { HealthResponse } from "@careerpath/contracts";
import type { Env } from "../../config/env";
import { checkDependencies, type HealthProbes } from "./health.service";

const READY_CACHE_MS = 5_000;

export function healthRouter(
  probes: HealthProbes,
  role: Env["ROLE"],
  guard: RequestHandler,
): Router {
  const router = Router();
  let ready: { at: number; value: Promise<boolean> } | undefined;
  const isReady = () => {
    if (!ready || Date.now() - ready.at > READY_CACHE_MS) {
      ready = {
        at: Date.now(),
        value: checkDependencies(probes).then((checks) =>
          Object.values(checks).every((c) => c.status === "up"),
        ),
      };
    }
    return ready.value;
  };

  router.get("/health/live", (_req, res) => {
    res.json({ status: "ok" });
  });

  router.get("/health/ready", async (_req, res) => {
    res.set("Cache-Control", "no-store").json({ ready: await isReady() });
  });

  router.get("/health", guard, async (req, res) => {
    const checks = await checkDependencies(probes);
    const allUp = Object.values(checks).every((c) => c.status === "up");
    if (!allUp) req.log?.warn({ checks, role }, "health check degraded");
    const body: HealthResponse = {
      status: allUp ? "ok" : "degraded",
      services: {
        data: checks.postgres.status,
        processing: checks.redisQueue.status,
        limits: checks.redisCache.status,
      },
    };
    res.status(allUp ? 200 : 503).json(body);
  });

  return router;
}
