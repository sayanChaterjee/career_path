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

  router.get("/health", guard, async (_req, res) => {
    const checks = await checkDependencies(probes);
    const allUp = Object.values(checks).every((c) => c.status === "up");
    const body: HealthResponse = {
      status: allUp ? "ok" : "degraded",
      role,
      uptimeSeconds: Math.round(process.uptime()),
      checks,
    };
    res.status(allUp ? 200 : 503).json(body);
  });

  return router;
}
