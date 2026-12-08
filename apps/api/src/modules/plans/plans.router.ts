import express, { Router, type RequestHandler } from "express";
import { z } from "zod";
import { PlanRequest, PlanRevision, type Plan, type PlanStatus } from "@careerpath/contracts";
import { AppError } from "../../lib/errors";
import { ownerHashOf } from "../../lib/owner";
import type { StreamSlots } from "../../lib/streams";
import type { ProgressHub } from "../resumes/progress-hub";
import type { PlanRepository } from "./plans.repository";
import type { PlanService } from "./plans.service";

export type PlansRouterDeps = {
  service: PlanService;
  repo: PlanRepository;
  hub: ProgressHub;
  limiter: RequestHandler;
  sse?: { heartbeatMs?: number; pollMs?: number; maxMs?: number };
  streams: StreamSlots;
};

const Id = z.uuid();
const TERMINAL: PlanStatus[] = ["succeeded", "failed"];

function parseId(raw: unknown, what: string): string {
  const parsed = Id.safeParse(raw);
  if (!parsed.success) throw new AppError(404, "not_found", `${what} not found`);
  return parsed.data;
}

export function plansRouter({
  service,
  repo,
  hub,
  limiter,
  sse = {},
  streams,
}: PlansRouterDeps): Router {
  const router = Router();

  router.post("/:id/plans", express.json({ limit: "10kb" }), limiter, async (req, res) => {
    const resumeId = parseId(req.params.id, "Resume");
    const input = PlanRequest.parse(req.body ?? {});
    const accepted = await service.create(resumeId, ownerHashOf(res), input);
    res.status(202).location(accepted.links.self).json(accepted);
  });

  router.post(
    "/:id/plans/:planId/revise",
    express.json({ limit: "10kb" }),
    limiter,
    async (req, res) => {
      const resumeId = parseId(req.params.id, "Resume");
      const planId = parseId(req.params.planId, "Plan");
      const input = PlanRevision.parse(req.body ?? {});
      const accepted = await service.revise(resumeId, planId, ownerHashOf(res), input);
      res.status(202).location(accepted.links.self).json(accepted);
    },
  );

  router.get("/:id/plans", async (req, res) => {
    const resumeId = parseId(req.params.id, "Resume");
    res.json(await service.list(resumeId, ownerHashOf(res)));
  });

  async function load(req: express.Request, res: express.Response): Promise<Plan> {
    const resumeId = parseId(req.params.id, "Resume");
    const planId = parseId(req.params.planId, "Plan");
    const plan = await repo.forOwner(planId, ownerHashOf(res));
    if (!plan || plan.resumeId !== resumeId) throw new AppError(404, "not_found", "Plan not found");
    return plan;
  }

  router.get("/:id/plans/:planId", async (req, res) => {
    res.json(await load(req, res));
  });

  router.get("/:id/plans/:planId/events", async (req, res) => {
    const first = await load(req, res);
    const owner = ownerHashOf(res);
    const release = streams.acquire(owner);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();

    let last = "";
    let closed = false;
    let seq = 0;
    const timers: NodeJS.Timeout[] = [];
    const close = () => {
      if (closed) return;
      closed = true;
      release();
      unsubscribe();
      timers.forEach(clearInterval);
      res.end();
    };
    const emit = (plan: Plan) => {
      const key = `${plan.status}|${plan.step ?? ""}`;
      if (key !== last && !closed) {
        last = key;
        const data = { id: plan.id, status: plan.status, step: plan.step, error: plan.error };
        res.write(`id: ${++seq}\nevent: status\ndata: ${JSON.stringify(data)}\n\n`);
      }
      if (TERMINAL.includes(plan.status)) close();
    };
    const refresh = async () => {
      if (closed) return;
      try {
        const plan = await repo.forOwner(first.id, owner);
        if (!plan) return close();
        emit(plan);
      } catch (err) {
        req.log?.warn({ err }, "sse refresh failed");
      }
    };
    const unsubscribe = hub.subscribe(first.id, () => void refresh());
    req.on("close", close);
    timers.push(setInterval(() => !closed && res.write(": ping\n\n"), sse.heartbeatMs ?? 15_000));
    timers.push(setInterval(() => void refresh(), sse.pollMs ?? 3_000));
    timers.push(setTimeout(close, sse.maxMs ?? 10 * 60_000));
    emit(first);
  });

  return router;
}
