import { randomBytes, randomUUID } from "node:crypto";
import type { SessionUser } from "@careerpath/contracts";
import { hashToken, ownerKey } from "../../src/lib/owner";
import type { AuthDeps } from "../../src/modules/auth/auth.router";

const unused = async (): Promise<never> => {
  throw new Error("not used in this test");
};

export function testAuth() {
  const sessions = new Map<string, SessionUser>();
  const auth: AuthDeps = {
    repo: {
      findSession: async (hash) => sessions.get(hash),
      upsertUser: unused,
      createSession: unused,
      deleteSession: async (hash) => {
        sessions.delete(hash);
      },
      deleteUser: unused,
      userStatus: unused,
      deleteSessionsForUser: unused,
    },
    google: null,
    allowedEmails: null,
    sessionDays: 14,
    limiter: (_req, _res, next) => next(),
  };
  function signIn(user?: SessionUser) {
    const token = randomBytes(32).toString("base64url");
    const u = user ?? {
      id: randomUUID(),
      email: `user-${sessions.size}@example.com`,
      name: null,
      picture: null,
    };
    sessions.set(hashToken(token), u);
    return { cookie: `cp_session=${token}`, user: u, ownerHash: ownerKey(u.id) };
  }
  return { auth, signIn };
}
