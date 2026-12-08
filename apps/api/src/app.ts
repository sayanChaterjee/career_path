import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Logger } from "pino";
import type { Env } from "./config/env";
import { errorHandler, notFound } from "./lib/errors";
import { internalOnly } from "./lib/internal";
import { requireUser, sameOrigin } from "./lib/owner";
import { streamSlots } from "./lib/streams";
import { authRouter, type AuthDeps } from "./modules/auth/auth.router";
import { resumeCareerRouter, rolesRouter } from "./modules/career/career.router";
import type { CareerService } from "./modules/career/career.service";
import { healthRouter } from "./modules/health/health.router";
import { plansRouter, type PlansRouterDeps } from "./modules/plans/plans.router";
import type { HealthProbes } from "./modules/health/health.service";
import { resumesRouter, type ResumesRouterDeps } from "./modules/resumes/resumes.router";

export interface AppDeps {
  env: Pick<Env, "ROLE" | "WEB_ORIGIN"> & Partial<Pick<Env, "NODE_ENV" | "INTERNAL_API_KEY">>;
  logger: Logger;
  probes: HealthProbes;
  resumes?: Omit<ResumesRouterDeps, "streams">;
  career?: CareerService;
  plans?: Omit<PlansRouterDeps, "streams">;
  auth?: AuthDeps;
  streamsPerUser?: number;
}

export function createApp({
  env,
  logger,
  probes,
  resumes,
  career,
  plans,
  auth,
  streamsPerUser = 6,
}: AppDeps): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers["x-request-id"];
        const id = typeof incoming === "string" && incoming.length <= 128 ? incoming : randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url?.startsWith("/health") ?? false },
      serializers: {
        req: (req: { url?: string }) => ({ ...req, url: req.url?.split("?")[0] }),
      },
    }),
  );
  app.use(internalOnly(env.INTERNAL_API_KEY));
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));

  const secure = env.NODE_ENV === "production";
  const guard = requireUser(auth?.repo.findSession, secure);
  const streams = streamSlots(streamsPerUser);
  if (auth) app.use("/auth", sameOrigin(env.WEB_ORIGIN), authRouter(auth, guard, secure));
  if (resumes) {
    app.use(
      "/resumes",
      sameOrigin(env.WEB_ORIGIN),
      guard,
      resumesRouter({ ...resumes, streams }),
      ...(career ? [resumeCareerRouter(career, resumes.repo)] : []),
      ...(plans ? [plansRouter({ ...plans, streams })] : []),
    );
  }

  app.use(express.json({ limit: "100kb" }));

  app.use(healthRouter(probes, env.ROLE, guard));
  if (career) app.use(["/roles", "/paths"], guard);
  if (career) app.use(rolesRouter(career));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
