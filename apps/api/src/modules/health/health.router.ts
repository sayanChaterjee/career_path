import { Router, type RequestHandler } from "express";
import type { HealthResponse } from "@careerpath/contracts";
import type { Env } from "../../config/env";
import { checkDependencies, type HealthProbes } from "./health.service";

export function healthRouter(
  probes: HealthProbes,
  role: Env["ROLE"],
  guard: RequestHandler,
): Router {
  const router = Router();

  router.get("/health/live", (_req, res) => {
    res.json({ status: "ok" });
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
