import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { SessionUser } from "@careerpath/contracts";
import { resumes, sessions, users, type Database } from "@careerpath/db";
import type { GoogleIdentity } from "./google";

export function createAuthRepository(db: Database) {
  return {
    async upsertUser(identity: GoogleIdentity): Promise<SessionUser> {
      const [row] = await db
        .insert(users)
        .values({
          googleSub: identity.sub,
          email: identity.email,
          name: identity.name,
          picture: identity.picture,
        })
        .onConflictDoUpdate({
          target: users.googleSub,
          set: {
            email: identity.email,
            name: identity.name,
            picture: identity.picture,
            lastLoginAt: sql`now()`,
          },
        })
        .returning({ id: users.id, email: users.email, name: users.name, picture: users.picture });
      return row!;
    },

    async userExists(googleSub: string): Promise<boolean> {
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.googleSub, googleSub));
      return row !== undefined;
    },

    async deleteSessionsForUser(userId: string) {
      await db.delete(sessions).where(eq(sessions.userId, userId));
    },

    async createSession(tokenHash: string, userId: string, expiresAt: Date) {
      await db.insert(sessions).values({ tokenHash, userId, expiresAt });
    },

    async findSession(tokenHash: string, now = new Date()): Promise<SessionUser | undefined> {
      const [row] = await db
        .select({ id: users.id, email: users.email, name: users.name, picture: users.picture })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)));
      return row;
    },

    async deleteSession(tokenHash: string) {
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    },

    async deleteUser(userId: string, ownerHash: string) {
      await db.transaction(async (tx) => {
        await tx.delete(resumes).where(eq(resumes.ownerHash, ownerHash));
        await tx.delete(users).where(eq(users.id, userId));
      });
    },

    async deleteExpiredSessions(now = new Date()) {
      const rows = await db
        .delete(sessions)
        .where(lt(sessions.expiresAt, now))
        .returning({ tokenHash: sessions.tokenHash });
      return rows.length;
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
