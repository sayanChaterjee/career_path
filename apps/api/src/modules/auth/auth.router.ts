import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  Router,
  type CookieOptions,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import type { Me } from "@careerpath/contracts";
import {
  hashToken,
  ownerHashOf,
  readCookie,
  sessionCookieName,
  sessionToken,
  userOf,
} from "../../lib/owner";
import type { AuthRepository } from "./auth.repository";
import type { GoogleClient } from "./google";
import type { HumanCheck } from "./turnstile";

export type AuthDeps = {
  repo: Pick<
    AuthRepository,
    | "upsertUser"
    | "createSession"
    | "findSession"
    | "deleteSession"
    | "deleteUser"
    | "userStatus"
    | "deleteSessionsForUser"
  >;
  google: GoogleClient | null;
  allowedEmails: string[] | null;
  sessionDays: number;
  limiter: RequestHandler;
  allowSignUp?: (ip: string) => Promise<boolean>;
  isHuman?: HumanCheck;
  clientIp?: (req: Request, res: Response) => string;
};

const FLOW_MAX_AGE_MS = 10 * 60_000;
const NEXT_MAX_LENGTH = 512;

const random = () => randomBytes(32).toString("base64url");

export function safeNext(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > NEXT_MAX_LENGTH) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  if (/[\s\\]/.test(raw) || raw.startsWith("/api/") || raw.startsWith("/signin")) return "/";
  return raw;
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function authRouter(
  { repo, google, allowedEmails, sessionDays, limiter, allowSignUp, isHuman, clientIp }: AuthDeps,
  guard: RequestHandler,
  secure: boolean,
): Router {
  const router = Router();
  const flowCookie = secure ? "__Host-cp_oauth" : "cp_oauth";
  const sessionCookie = sessionCookieName(secure);
  const base: CookieOptions = { httpOnly: true, secure, sameSite: "lax", path: "/" };

  const fail = (res: Response, code: string) => {
    res.redirect(303, `/signin?error=${code}`);
  };

  router.get("/google", limiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!google) return fail(res, "unavailable");
    if (isHuman) {
      const token = typeof req.query.cf === "string" ? req.query.cf : undefined;
      const ip = clientIp ? clientIp(req, res) : (req.ip ?? "unknown");
      if (!(await isHuman(token, ip))) return fail(res, "challenge");
    }
    const state = random();
    const verifier = random();
    const nonce = random();
    const next = Buffer.from(safeNext(req.query.next)).toString("base64url");
    res.cookie(flowCookie, [state, verifier, nonce, next].join("."), {
      ...base,
      maxAge: FLOW_MAX_AGE_MS,
    });
    const codeChallenge = createHash("sha256").update(verifier).digest("base64url");
    res.redirect(303, google.authorizationUrl({ state, codeChallenge, nonce }));
  });

  router.get("/google/callback", limiter, async (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const flow = readCookie(req.headers.cookie, flowCookie);
    res.clearCookie(flowCookie, base);
    if (!google) return fail(res, "unavailable");
    if (typeof req.query.error === "string") return fail(res, "cancelled");

    const [state, verifier, nonce, encodedNext] = flow?.split(".") ?? [];
    const { code, state: returned } = req.query;
    if (
      !state ||
      !verifier ||
      !nonce ||
      typeof code !== "string" ||
      typeof returned !== "string" ||
      !same(state, returned)
    ) {
      return fail(res, "expired");
    }

    let identity;
    try {
      identity = await google.exchange(code, verifier, nonce);
    } catch (err) {
      req.log?.warn({ err: (err as Error).message }, "google sign-in failed");
      return fail(res, "failed");
    }
    if (!identity.emailVerified) return fail(res, "unverified");
    if (allowedEmails && !allowedEmails.includes(identity.email)) {
      req.log?.info("sign-in refused: email not on the allowlist");
      return fail(res, "not_allowed");
    }

    try {
      const status = await repo.userStatus(identity.sub);
      if (status === "blocked") {
        req.log?.warn("sign-in refused: account is blocked");
        return fail(res, "blocked");
      }
      if (allowSignUp && status === "new") {
        const ip = clientIp ? clientIp(req, res) : (req.ip ?? "unknown");
        if (!(await allowSignUp(ip))) {
          req.log?.warn("sign-up refused: new-account limit reached");
          return fail(res, "signups_paused");
        }
      }
      const user = await repo.upsertUser(identity);
      const token = random();
      const expiresAt = new Date(Date.now() + sessionDays * 24 * 3600_000);
      await repo.createSession(hashToken(token), user.id, expiresAt);
      res.cookie(sessionCookie, token, { ...base, expires: expiresAt });
      res.redirect(303, safeNext(Buffer.from(encodedNext ?? "", "base64url").toString()));
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", guard, (_req, res) => {
    const body: Me = { user: userOf(res) };
    res.json(body);
  });

  router.post("/logout", async (req, res, next) => {
    try {
      const token = sessionToken(req.headers.cookie, secure);
      if (token) await repo.deleteSession(hashToken(token));
      res.clearCookie(sessionCookie, base);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.post("/logout-all", guard, async (_req, res, next) => {
    try {
      await repo.deleteSessionsForUser(userOf(res).id);
      res.clearCookie(sessionCookie, base);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.delete("/me", guard, async (_req, res, next) => {
    try {
      await repo.deleteUser(userOf(res).id, ownerHashOf(res));
      res.clearCookie(sessionCookie, base);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
