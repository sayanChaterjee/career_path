import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Logger } from "pino";
import type { Env } from "./config/env";
import { errorHandler, notFound } from "./lib/errors";
import { healthRouter } from "./modules/health/health.router";
import type { HealthProbes } from "./modules/health/health.service";

export interface AppDeps {
  env: Pick<Env, "ROLE" | "WEB_ORIGIN">;
  logger: Logger;
  probes: HealthProbes;
}

/** Build the Express app from its dependencies, so tests can pass fakes. */
export function createApp({ env, logger, probes }: AppDeps): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1); // behind Vercel / Render proxies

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
    }),
  );
  app.use(helmet());
  // Browser traffic normally arrives through the Next.js rewrite (same origin);
  // CORS only matters when the web app calls the API directly.
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "100kb" }));

  app.use(healthRouter(probes, env.ROLE));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
