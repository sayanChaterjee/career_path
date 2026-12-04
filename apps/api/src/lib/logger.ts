import { pino, type Logger } from "pino";
import type { Env } from "../config/env";

export function createLogger(env: Pick<Env, "LOG_LEVEL" | "NODE_ENV" | "ROLE">): Logger {
  return pino({
    level: env.LOG_LEVEL,
    base: { role: env.ROLE },
    redact: ["req.headers.authorization", "req.headers.cookie"],
    ...(env.NODE_ENV === "development"
      ? { transport: { target: "pino-pretty", options: { singleLine: true } } }
      : {}),
  });
}
