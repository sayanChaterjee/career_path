import { createHash } from "node:crypto";
import { pino } from "pino";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Me } from "@careerpath/contracts";
import type { DbHandle } from "@careerpath/db";
import { createApp } from "../src/app";
import { hashToken, ownerKey } from "../src/lib/owner";
import { createAuthRepository, type AuthRepository } from "../src/modules/auth/auth.repository";
import type { AuthDeps } from "../src/modules/auth/auth.router";
import type { GoogleClient, GoogleIdentity } from "../src/modules/auth/google";
import { apiTestDb, hasTestDb } from "./helpers/db";

const ORIGIN = "http://localhost:3100";

function fakeGoogle() {
  const identities = new Map<string, GoogleIdentity | Error>();
  const challenges = new Map<string, string>();
  const client: GoogleClient = {
    authorizationUrl({ state, codeChallenge, nonce }) {
      challenges.set(state, codeChallenge);
      return `https://accounts.example/auth?state=${state}&nonce=${nonce}`;
    },
    async exchange(code, verifier) {
      const known = [...challenges.values()].includes(
        createHash("sha256").update(verifier).digest("base64url"),
      );
      if (!known) throw new Error("PKCE verifier does not match");
      const identity = identities.get(code);
      if (!identity) throw new Error("unknown code");
      if (identity instanceof Error) throw identity;
      return identity;
    },
  };
  return { client, identities };
}

const ada: GoogleIdentity = {
  sub: "google-ada",
  email: "ada@example.com",
  emailVerified: true,
  name: "Ada",
  picture: null,
};

function cookiesOf(res: request.Response): Record<string, string> {
  const raw = res.headers["set-cookie"] as unknown as string[] | undefined;
  return Object.fromEntries(
    (raw ?? []).map((c) => {
      const [pair] = c.split(";");
      const eq = pair!.indexOf("=");
      return [pair!.slice(0, eq), c];
    }),
  );
}

const value = (cookie: string) => cookie.split(";")[0]!;

describe.skipIf(!hasTestDb)("Google sign-in", () => {
  let handle: DbHandle;
  let repo: AuthRepository;
  let google: ReturnType<typeof fakeGoogle>;
  let auth: AuthDeps;
  let app: ReturnType<typeof createApp>;

  const build = () =>
    createApp({
      env: { ROLE: "api", WEB_ORIGIN: ORIGIN, NODE_ENV: "test" },
      logger: pino({ level: "silent" }),
      probes: { postgres: async () => 1, redisQueue: async () => 1, redisCache: async () => 1 },
      auth,
    });

  beforeAll(async () => {
    handle = await apiTestDb();
    repo = createAuthRepository(handle.db);
  });

  afterAll(async () => {
    await handle?.close();
  });

  beforeEach(async () => {
    await handle.pool.query("truncate users, resumes cascade");
    google = fakeGoogle();
    auth = {
      repo,
      google: google.client,
      allowedEmails: null,
      sessionDays: 14,
      limiter: (_req, _res, next) => next(),
    };
    app = build();
  });

  async function start(next = "/resumes/abc?from=qa") {
    const res = await request(app).get(`/auth/google?next=${encodeURIComponent(next)}`);
    expect(res.status).toBe(303);
    const flow = cookiesOf(res)["cp_oauth"]!;
    const state = new URL(res.headers.location!).searchParams.get("state")!;
    return { flow, state };
  }

  async function signIn(identity: GoogleIdentity | Error = ada, code = "code-1") {
    google.identities.set(code, identity);
    const { flow, state } = await start();
    const res = await request(app)
      .get(`/auth/google/callback?code=${code}&state=${state}`)
      .set("Cookie", value(flow));
    return res;
  }

  it("starts the flow with a short-lived, http-only flow cookie", async () => {
    const res = await request(app).get("/auth/google");
    expect(res.headers.location).toMatch(/^https:\/\/accounts\.example\/auth\?state=/);
    const flow = cookiesOf(res)["cp_oauth"]!;
    expect(flow).toMatch(/HttpOnly/i);
    expect(flow).toMatch(/SameSite=Lax/i);
    expect(flow).toMatch(/Max-Age=600/);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("signs in, stores only a hash of the session token and returns to the page", async () => {
    const res = await signIn();
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/resumes/abc?from=qa");
    const cookies = cookiesOf(res);
    const session = cookies["cp_session"]!;
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Lax/i);
    expect(cookies["cp_oauth"]).toMatch(/Expires=Thu, 01 Jan 1970/);

    const token = value(session).split("=")[1]!;
    const stored = await handle.pool.query("select token_hash from sessions");
    expect(stored.rows).toEqual([{ token_hash: hashToken(token) }]);

    const me = Me.parse(
      (await request(app).get("/auth/me").set("Cookie", value(session)).expect(200)).body,
    );
    expect(me.user).toMatchObject({ email: "ada@example.com", name: "Ada" });

    const again = await signIn({ ...ada, name: "Ada L." }, "code-2");
    expect(again.status).toBe(303);
    const users = await handle.pool.query("select name from users");
    expect(users.rows).toEqual([{ name: "Ada L." }]);
  });

  it("refuses a callback whose state does not match, or with no flow cookie", async () => {
    google.identities.set("code-1", ada);
    const { flow } = await start();
    const forged = await request(app)
      .get("/auth/google/callback?code=code-1&state=attacker")
      .set("Cookie", value(flow));
    expect(forged.headers.location).toBe("/signin?error=expired");
    expect(cookiesOf(forged)["cp_session"]).toBeUndefined();

    const { state } = await start();
    const bare = await request(app).get(`/auth/google/callback?code=code-1&state=${state}`);
    expect(bare.headers.location).toBe("/signin?error=expired");
    expect((await handle.pool.query("select 1 from sessions")).rowCount).toBe(0);
  });

  it("reports cancelled, failed and unverified sign-ins without a session", async () => {
    const { flow, state } = await start();
    const cancelled = await request(app)
      .get(`/auth/google/callback?error=access_denied&state=${state}`)
      .set("Cookie", value(flow));
    expect(cancelled.headers.location).toBe("/signin?error=cancelled");

    expect((await signIn(new Error("token endpoint answered 400"), "bad")).headers.location).toBe(
      "/signin?error=failed",
    );
    expect((await signIn({ ...ada, emailVerified: false }, "c3")).headers.location).toBe(
      "/signin?error=unverified",
    );
    expect((await handle.pool.query("select 1 from sessions")).rowCount).toBe(0);
  });

  it("admits only allowlisted emails when an allowlist is set", async () => {
    auth.allowedEmails = ["grace@example.com"];
    app = build();
    expect((await signIn()).headers.location).toBe("/signin?error=not_allowed");
    const grace = await signIn({ ...ada, sub: "google-grace", email: "grace@example.com" }, "g");
    expect(grace.headers.location).toBe("/resumes/abc?from=qa");
  });

  it("caps new accounts but always lets existing users back in", async () => {
    let left = 1;
    auth.allowSignUp = async () => left-- > 0;
    app = build();
    expect((await signIn()).headers.location).toBe("/resumes/abc?from=qa");
    const grace = await signIn({ ...ada, sub: "google-grace", email: "grace@example.com" }, "g");
    expect(grace.headers.location).toBe("/signin?error=signups_paused");
    expect(cookiesOf(grace)["cp_session"]).toBeUndefined();
    expect((await signIn(ada, "code-2")).headers.location).toBe("/resumes/abc?from=qa");
  });

  it("a blocked account loses its sessions and cannot sign in again, until unblocked", async () => {
    const session = value(cookiesOf(await signIn())["cp_session"]!);
    const { id } = (await handle.pool.query("select id from users")).rows[0];
    await repo.setBlocked(id, true);
    await request(app).get("/auth/me").set("Cookie", session).expect(401);
    expect((await signIn(ada, "code-2")).headers.location).toBe("/signin?error=blocked");
    await repo.setBlocked(id, false);
    expect((await signIn(ada, "code-3")).headers.location).toBe("/resumes/abc?from=qa");
  });

  it("asks for a passed bot check before going to Google, when one is configured", async () => {
    auth.isHuman = async (token) => token === "good";
    app = build();
    const missing = await request(app).get("/auth/google?next=/dashboard");
    expect(missing.headers.location).toBe("/signin?error=challenge");
    const bad = await request(app).get("/auth/google?cf=bad");
    expect(bad.headers.location).toBe("/signin?error=challenge");
    const good = await request(app).get("/auth/google?cf=good");
    expect(good.headers.location).toMatch(/^https:\/\/accounts\.example\//);
  });

  it("signs out of every device at once", async () => {
    const first = value(cookiesOf(await signIn())["cp_session"]!);
    const second = value(cookiesOf(await signIn(ada, "code-2"))["cp_session"]!);
    await request(app)
      .post("/auth/logout-all")
      .set("Origin", ORIGIN)
      .set("Cookie", first)
      .expect(204);
    await request(app).get("/auth/me").set("Cookie", first).expect(401);
    await request(app).get("/auth/me").set("Cookie", second).expect(401);
  });

  it("never redirects off site after sign-in", async () => {
    google.identities.set("code-1", ada);
    const { flow, state } = await start("//evil.example/x");
    const res = await request(app)
      .get(`/auth/google/callback?code=code-1&state=${state}`)
      .set("Cookie", value(flow));
    expect(res.headers.location).toBe("/");
  });

  it("signs out, and expired sessions stop working and are swept", async () => {
    const session = value(cookiesOf(await signIn())["cp_session"]!);
    await request(app).post("/auth/logout").set("Origin", "https://evil.example").expect(403);
    await request(app)
      .post("/auth/logout")
      .set("Origin", ORIGIN)
      .set("Cookie", session)
      .expect(204);
    await request(app).get("/auth/me").set("Cookie", session).expect(401);

    const second = value(cookiesOf(await signIn(ada, "code-2"))["cp_session"]!);
    await handle.pool.query("update sessions set expires_at = now() - interval '1 minute'");
    await request(app).get("/auth/me").set("Cookie", second).expect(401);
    expect(await repo.deleteExpiredSessions()).toBe(1);
  });

  it("deletes the account with its resumes and sessions, and nobody else's", async () => {
    const session = value(cookiesOf(await signIn())["cp_session"]!);
    const { id } = (await handle.pool.query("select id from users")).rows[0];
    const insert = (owner: string, sha: string) =>
      handle.pool.query(
        `insert into resumes (owner_hash, status, source_type, sha256, size_bytes, expires_at)
         values ($1, 'succeeded', 'text', $2, 10, now() + interval '1 day')`,
        [owner, sha],
      );
    await insert(ownerKey(id), "mine");
    await insert(ownerKey("00000000-0000-4000-8000-000000000000"), "theirs");

    await request(app).delete("/auth/me").set("Origin", ORIGIN).set("Cookie", session).expect(204);
    const left = await handle.pool.query("select sha256 from resumes");
    expect(left.rows).toEqual([{ sha256: "theirs" }]);
    expect((await handle.pool.query("select 1 from users")).rowCount).toBe(0);
    expect((await handle.pool.query("select 1 from sessions")).rowCount).toBe(0);
  });

  it("is unavailable, not open, when Google is not configured", async () => {
    auth.google = null;
    app = build();
    const res = await request(app).get("/auth/google");
    expect(res.headers.location).toBe("/signin?error=unavailable");
    await request(app).get("/auth/me").expect(401);
  });
});
