import { createHash, randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import { AppError } from "./errors";

export const OWNER_COOKIE = "cp_owner";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const MAX_AGE_SECONDS = 30 * 24 * 3600;

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

export function hashOwnerToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function ownerSession({ secure }: { secure: boolean }): RequestHandler {
  return (req, res, next) => {
    let token = readCookie(req.headers.cookie, OWNER_COOKIE);
    if (!token || !TOKEN.test(token)) {
      token = randomBytes(32).toString("base64url");
      res.cookie(OWNER_COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        secure,
        path: "/",
        maxAge: MAX_AGE_SECONDS * 1000,
      });
    }
    res.locals.ownerHash = hashOwnerToken(token);
    next();
  };
}

export function sameOrigin(allowed: string): RequestHandler {
  return (req, _res, next) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
    const origin = req.headers.origin;
    if (origin && origin !== allowed)
      return next(new AppError(403, "forbidden_origin", "Cross-site request refused"));
    next();
  };
}

export function ownerHashOf(res: { locals: Record<string, unknown> }): string {
  const hash = res.locals.ownerHash;
  if (typeof hash !== "string") throw new AppError(500, "internal", "Owner session missing");
  return hash;
}
