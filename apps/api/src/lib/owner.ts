import { createHash } from "node:crypto";
import type { RequestHandler, Response } from "express";
import type { SessionUser } from "@careerpath/contracts";
import { AppError } from "./errors";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export type SessionLookup = (tokenHash: string) => Promise<SessionUser | undefined>;

export function sessionCookieName(secure: boolean): string {
  return secure ? "__Host-cp_session" : "cp_session";
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function ownerKey(userId: string): string {
  return createHash("sha256").update(`user:${userId}`).digest("hex");
}

export function sessionToken(header: string | undefined, secure: boolean): string | undefined {
  const token = readCookie(header, sessionCookieName(secure));
  return token && TOKEN.test(token) ? token : undefined;
}

const unauthenticated = () => new AppError(401, "unauthenticated", "Sign in to continue");

export function requireUser(lookup: SessionLookup | undefined, secure: boolean): RequestHandler {
  return async (req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!lookup) return next(unauthenticated());
    const token = sessionToken(req.headers.cookie, secure);
    if (!token) return next(unauthenticated());
    try {
      const user = await lookup(hashToken(token));
      if (!user) return next(unauthenticated());
      res.locals.user = user;
      res.locals.ownerHash = ownerKey(user.id);
      next();
    } catch (err) {
      next(err);
    }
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
  if (typeof hash !== "string") throw unauthenticated();
  return hash;
}

export function userOf(res: Response): SessionUser {
  const user = res.locals.user as SessionUser | undefined;
  if (!user) throw unauthenticated();
  return user;
}
