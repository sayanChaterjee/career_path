import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Request, RequestHandler, Response } from "express";
import { AppError } from "./errors";

export const INTERNAL_KEY_HEADER = "x-internal-key";
export const CLIENT_IP_HEADER = "x-client-ip";
const PUBLIC_PATHS = new Set(["/health/live"]);

const digest = (value: string) => createHash("sha256").update(value).digest();

export function internalOnly(key: string | undefined): RequestHandler {
  if (!key) return (_req, _res, next) => next();
  const expected = digest(key);
  return (req, res, next) => {
    if (PUBLIC_PATHS.has(req.path)) return next();
    const given = req.headers[INTERNAL_KEY_HEADER];
    if (typeof given !== "string" || !timingSafeEqual(digest(given), expected)) {
      return next(new AppError(404, "not_found", "Not found"));
    }
    const ip = req.headers[CLIENT_IP_HEADER];
    if (typeof ip === "string" && isIP(ip)) res.locals.clientIp = ip;
    next();
  };
}

export function clientIp(req: Request, res: Response): string {
  const ip = res.locals.clientIp;
  return typeof ip === "string" ? ip : (req.ip ?? "unknown");
}
