import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { inArray, like } from "drizzle-orm";
import { createDb, resumes, sessions, users } from "@careerpath/db";
import { hashToken, ownerKey } from "../lib/owner";

const [command = "seed", countArg = "60"] = process.argv.slice(2);
const out = new URL("../../../../load/.sessions.json", import.meta.url);
const url = process.env.DATABASE_URL;
if (!url || /neon\.tech/.test(url)) throw new Error("Load sessions are for a local database only");

const { db, close } = createDb(url);
try {
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(like(users.email, "load-%@load.test"));
  if (existing.length) {
    await db.delete(resumes).where(
      inArray(
        resumes.ownerHash,
        existing.map((u) => ownerKey(u.id)),
      ),
    );
    await db.delete(users).where(like(users.email, "load-%@load.test"));
  }
  if (command === "clean") {
    console.log(`removed ${existing.length} load users and their data`);
  } else {
    const tokens: string[] = [];
    const expiresAt = new Date(Date.now() + 6 * 3600_000);
    for (let i = 0; i < Number(countArg); i++) {
      const [user] = await db
        .insert(users)
        .values({ googleSub: `load-${i}`, email: `load-${i}@load.test`, name: `Load ${i}` })
        .returning({ id: users.id });
      const token = randomBytes(32).toString("base64url");
      await db
        .insert(sessions)
        .values({ tokenHash: hashToken(token), userId: user!.id, expiresAt });
      tokens.push(token);
    }
    writeFileSync(out, JSON.stringify(tokens));
    console.log(`seeded ${tokens.length} load sessions`);
  }
} finally {
  await close();
}
