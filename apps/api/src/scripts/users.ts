import { eq } from "drizzle-orm";
import { createDb, users } from "@careerpath/db";
import { ownerKey } from "../lib/owner";
import { createCacheRedis } from "../lib/redis";
import { createAuthRepository } from "../modules/auth/auth.repository";

const USAGE = `Usage:
  npm run users -- top              today's AI tokens per user
  npm run users -- find <who>       email or owner hash from the logs
  npm run users -- block <who>      sign out everywhere and refuse sign-in
  npm run users -- unblock <who>`;

const [command, who] = process.argv.slice(2);
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");
const { db, close } = createDb(databaseUrl);

type Row = { id: string; email: string; createdAt: Date; blockedAt: Date | null };

async function everyone(): Promise<Row[]> {
  return db
    .select({
      id: users.id,
      email: users.email,
      createdAt: users.createdAt,
      blockedAt: users.blockedAt,
    })
    .from(users);
}

async function resolve(target: string | undefined): Promise<Row> {
  if (!target) throw new Error(USAGE);
  const rows = await everyone();
  const lower = target.toLowerCase();
  const row = rows.find((r) => r.email === lower || ownerKey(r.id) === lower);
  if (!row) throw new Error(`No user matches ${target}`);
  return row;
}

const describe = (r: Row) =>
  `${r.email}  owner ${ownerKey(r.id).slice(0, 12)}…  joined ${r.createdAt.toISOString().slice(0, 10)}  ${r.blockedAt ? `BLOCKED since ${r.blockedAt.toISOString()}` : "active"}`;

async function top() {
  const url = process.env.REDIS_CACHE_URL;
  if (!url) throw new Error("REDIS_CACHE_URL is not set");
  const redis = createCacheRedis(url);
  try {
    const day = Math.floor(Date.now() / 86_400_000);
    const keys: string[] = [];
    let cursor = "0";
    do {
      const [next, batch] = await redis.scan(cursor, "MATCH", `llm:owner:*:${day}`, "COUNT", 500);
      cursor = next;
      keys.push(...batch);
    } while (cursor !== "0");
    if (keys.length === 0) return console.log("No AI use recorded today.");
    const values = await redis.mget(...keys);
    const byOwner = new Map((await everyone()).map((r) => [ownerKey(r.id), r]));
    keys
      .map((key, i) => ({ owner: key.split(":")[2]!, tokens: Number(values[i] ?? 0) }))
      .sort((a, b) => b.tokens - a.tokens)
      .slice(0, 20)
      .forEach(({ owner, tokens }) => {
        const row = byOwner.get(owner);
        console.log(
          `${String(tokens).padStart(8)} tokens  ${row ? describe(row) : `${owner.slice(0, 12)}… (deleted)`}`,
        );
      });
  } finally {
    redis.disconnect();
  }
}

try {
  const repo = createAuthRepository(db);
  if (command === "top") await top();
  else if (command === "find") console.log(describe(await resolve(who)));
  else if (command === "block" || command === "unblock") {
    const row = await resolve(who);
    await repo.setBlocked(row.id, command === "block");
    const [after] = await db
      .select({
        id: users.id,
        email: users.email,
        createdAt: users.createdAt,
        blockedAt: users.blockedAt,
      })
      .from(users)
      .where(eq(users.id, row.id));
    console.log(describe(after!));
  } else console.log(USAGE);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await close();
}
