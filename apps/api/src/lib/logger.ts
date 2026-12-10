import { pino, type Logger } from "pino";
import type { Env } from "../config/env";

export function createLogger(env: Pick<Env, "LOG_LEVEL" | "NODE_ENV" | "ROLE">): Logger {
  return pino({
    level: env.LOG_LEVEL,
    base: { role: env.ROLE },
    redact: [
      "req.headers.authorization",
      "req.headers.cookie",
      'req.headers["x-internal-key"]',
      'res.headers["set-cookie"]',
    ],
    ...(env.NODE_ENV === "development"
      ? { transport: { target: "pino-pretty", options: { singleLine: true } } }
      : {}),
  });
}

export const requestSerializers = {
  req: (req: { id?: unknown; method?: string; url?: string }) => ({
    id: req.id,
    method: req.method,
    url: req.url?.split("?")[0],
  }),
  res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
};

export const quietPath = (url: string | undefined) =>
  url === "/" || (url?.startsWith("/health") ?? false);
